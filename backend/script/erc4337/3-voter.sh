#!/usr/bin/env bash
# Terminal 3 : envoie un vote par ERC-4337 (js/erc4337-vote.mjs), comme le navigateur d'Alice.
# Avant : terminaux 1 et 2 lancés, et « Alto prêt » affiché dans le terminal 2.
# Lancer depuis la racine du projet :
#   bash script/erc4337/3-voter.sh                  vote d'Alice (Oui)
#   bash script/erc4337/3-voter.sh aliceOui         2e fois : double vote (refusé dans voter(), payé par le dépôt)
#   bash script/erc4337/3-voter.sh daveNonInscrit   Dave, non inscrit (refusé dans voter(), payé par le dépôt)
#   bash script/erc4337/3-voter.sh bobNon           vote de Bob (Non)

cd "$(dirname "$0")/../.." || exit 1
if ! curl -s -X POST -H 'content-type: application/json' \
    --data '{"jsonrpc":"2.0","id":1,"method":"eth_supportedEntryPoints","params":[]}' \
    http://127.0.0.1:3000 > /dev/null 2>&1; then
    echo "ERREUR : Alto ne répond pas. Lancer d'abord le terminal 2 et attendre « Alto prêt »."
    exit 1
fi
exec node js/erc4337-vote.mjs "$@"
