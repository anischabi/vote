#!/usr/bin/env bash
# Terminal 1 : la chaîne locale (anvil), neuve à chaque lancement.
# --disable-code-size-limit : EntryPoint, compilé sans optimiseur, dépasse la limite de 24 576 octets.
# Arrêter : Ctrl + C (anvil oublie tout).
# Lancer depuis la racine du projet : bash script/erc4337/1-anvil.sh

cd "$(dirname "$0")/../.." || exit 1
exec anvil --disable-code-size-limit
