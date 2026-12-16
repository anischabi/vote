#!/usr/bin/env bash
# Publie la page (version Sepolia) sur GitHub Pages : https://anischabi.github.io/vote-site/
# Lancer depuis frontend/ : npm run publier
#
# 1. Compile la version Sepolia (npm run build:sepolia -> dist/).
#    La clé Pimlico (frontend/.env.sepolia.local) se retrouve dans le JavaScript public : risque accepté
#    (forfait gratuit, limite de dépenses à 0 $).
# 2. Copie dist/ dans un dossier temporaire, avec .nojekyll (GitHub sert alors les fichiers tels quels).
# 3. Pousse ce dossier dans le dépôt PUBLIC anischabi/vote-site (branche main), en remplaçant l'ancienne version.
#    Le dépôt vote (le code) reste privé : seul le résultat de la compilation est publié.
set -euo pipefail

DEPOT="git@github.com:anischabi/vote-site.git"
cd "$(dirname "$0")/.."

npm run build:sepolia

TEMP="$(mktemp -d)"
trap 'rm -rf "$TEMP"' EXIT
cp -r dist/. "$TEMP/"
touch "$TEMP/.nojekyll"

cd "$TEMP"
git init -q -b main
git add -A
git commit -q -m "Publication du site ($(date '+%Y-%m-%d %H:%M'))"
git push -q --force "$DEPOT" main

echo
echo "Publié. Le site sera à jour dans environ une minute : https://anischabi.github.io/vote-site/"
