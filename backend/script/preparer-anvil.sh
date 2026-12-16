#!/usr/bin/env bash
# Prépare anvil pour le frontend : déploie Semaphore (si absent), puis envoie 100 ETH
# à chaque adresse donnée (tes comptes MetaMask).
#
# Avant : anvil lancé dans un autre terminal, de préférence avec son état sauvegardé :
#   anvil --state anvil-etat.json
# Utilisation, depuis le dossier backend/ :
#   bash script/preparer-anvil.sh 0xADRESSE1 0xADRESSE2 ...
# Sans adresse : déploie seulement Semaphore (les comptes d'anvil ont déjà 10 000 ETH).

set -e  # arrêter au premier échec

RPC=http://localhost:8545
# Compte 0 d'anvil : clé publique, à ne JAMAIS utiliser sur un vrai réseau.
CLE_ANVIL=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
# Adresse de Semaphore quand il est déployé en premier sur un anvil neuf (voir frontend/src/config.ts).
SEMAPHORE=0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0

# 1. Semaphore : déjà là (état sauvegardé) ? Sinon, on le déploie.
if [ "$(cast code $SEMAPHORE --rpc-url $RPC)" = "0x" ]; then
    echo "Déploiement de Semaphore..."
    forge script script/DeploySemaphore.s.sol --rpc-url $RPC --private-key $CLE_ANVIL --broadcast > /dev/null
    echo "Semaphore déployé à $SEMAPHORE"
else
    echo "Semaphore déjà déployé à $SEMAPHORE"
fi

# 2. 100 ETH pour chaque adresse donnée.
for adresse in "$@"; do
    cast send "$adresse" --value 100ether --private-key $CLE_ANVIL --rpc-url $RPC > /dev/null
    echo "100 ETH envoyés à $adresse (solde : $(cast balance "$adresse" --ether --rpc-url $RPC) ETH)"
done
