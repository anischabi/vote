#!/usr/bin/env bash
# Terminal 2 : déploie les contrats sur anvil, puis lance le bundler Alto (reste ouvert).
#   1. Semaphore (script/preparer-anvil.sh)
#   2. EntryPoint, fabrique, VoteAnonyme, VotePaymaster, dépôt, inscriptions d'Alice, Bob et Carol
#      (script/PreparerERC4337.s.sol, adresses dans erc4337-local.json)
#   3. Alto sur le port 3000. Son journal, très long, va dans alto.log (pas à l'écran).
# Avant : terminal 1 lancé (bash script/erc4337/1-anvil.sh).
# Arrêter : Ctrl + C.
# Lancer depuis la racine du projet : bash script/erc4337/2-deployer-et-alto.sh

set -e
cd "$(dirname "$0")/../.."
RPC=http://127.0.0.1:8545

echo "Attente d'anvil..."
until cast block-number --rpc-url $RPC > /dev/null 2>&1; do sleep 1; done
if [ "$(cast block-number --rpc-url $RPC)" != "0" ]; then
    echo "ERREUR : anvil n'est pas neuf. Arrêter le terminal 1 (Ctrl + C) et le relancer."
    exit 1
fi

echo "1/3 Compilation..."
forge build > /dev/null 2>&1

echo "2/3 Déploiement de Semaphore, puis des contrats ERC-4337 et inscriptions..."
bash script/preparer-anvil.sh > /dev/null
forge script script/PreparerERC4337.s.sol --rpc-url $RPC --broadcast --disable-code-size-limit > /dev/null
cat erc4337-local.json
echo ""

ENTRYPOINT=$(node -e "console.log(require('./erc4337-local.json').entryPoint)")
echo "3/3 Alto démarre (journal : alto.log). Prêt quand la ligne « Alto prêt » s'affiche."
# Clés publiques d'anvil : compte 9 = exécuteur (envoie handleOps), compte 8 = recharge l'exécuteur.
npx alto \
    --entrypoints "$ENTRYPOINT" \
    --rpc-url $RPC \
    --executor-private-keys 0x2a871d0798f97d79848a013d4936a73bf4cc922c825d33c1cf7073dff6d409c6 \
    --utility-private-key 0xdbda1821b80551c9d65939329250298aa3472ba22feea921c0cf5d620ea67b97 \
    --safe-mode false \
    --port 3000 > alto.log 2>&1 &
ALTO=$!
trap 'kill $ALTO 2> /dev/null' EXIT

until curl -s -X POST -H 'content-type: application/json' \
    --data '{"jsonrpc":"2.0","id":1,"method":"eth_supportedEntryPoints","params":[]}' \
    http://127.0.0.1:3000 2> /dev/null | grep -qi "$ENTRYPOINT"; do
    if ! kill -0 $ALTO 2> /dev/null; then echo "ERREUR : Alto s'est arrêté, voir alto.log"; exit 1; fi
    sleep 1
done
echo "Alto prêt sur http://127.0.0.1:3000 (EntryPoint $ENTRYPOINT). Laisser ce terminal ouvert."
wait $ALTO
