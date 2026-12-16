# Vote anonyme et gratuit sur Ethereum

Projet du cours MGL850. Le résultat d'un scrutin est public, mais personne ne sait qui a voté quoi (Semaphore). Le votant ne paie rien : l'organisation paie son inscription et son vote (ERC-4337).

Le rapport du projet est dans [rapport.pdf](rapport.pdf). La vidéo de démonstration (4 min 49, sans son) est dans [demo-vote.mp4](demo-vote.mp4).

## Essayer sans rien installer

La version Sepolia (réseau de test) est en ligne : **https://anischabi.github.io/vote-site/**

Il faut seulement un portefeuille dans le navigateur (ex. MetaMask) réglé sur Sepolia. Consulter les scrutins et voter ne demande aucun ETH. Créer un scrutin demande un peu d'ETH de test.

## Lancer en local

```
vote/
├── backend/    contrats Solidity (Foundry), scripts
└── frontend/   pages (Vue 3, TypeScript)
```

### À installer une seule fois

| Outil | Vérifier | Installer |
|---|---|---|
| Node.js 22 ou plus | `node -v` | https://nodejs.org |
| Foundry 1.8.6 (forge, cast, anvil) | `forge --version` | `curl -L https://foundry.paradigm.xyz \| bash`, puis `foundryup --install 1.8.6` (sous Windows, dans Git Bash) |
| Git, avec le sous-module forge-std | `ls backend/lib/forge-std` non vide | `git clone --recursive`, ou `git submodule update --init --recursive` |
| pnpm (facultatif) | `pnpm -v` | npm suffit, pnpm marche aussi |

Foundry s'installe dans `~/.foundry/bin`. Le lanceur du backend le trouve là même si le terminal ne le connaît pas encore.

Les dépendances (npm ou pnpm) s'installent toutes seules à chaque lancement depuis la racine.

### Une commande par partie

Deux terminaux, ouverts à la racine du projet. Le backend d'abord.

| Partie | Avec npm | Avec pnpm | Ce qu'elle lance | Adresses |
|---|---|---|---|---|
| Backend | `npm run backend` | `pnpm backend` | installation, forge build, anvil, Semaphore, EntryPoint, Alto | anvil : http://127.0.0.1:8545 · bundler Alto : http://127.0.0.1:4337 |
| Frontend | `npm run frontend` | `pnpm frontend` | installation, Vite (les pages) | http://localhost:5173 |

L'installation se fait avec l'outil qui lance la commande : npm avec `npm run`, pnpm avec `pnpm`. Ne pas mélanger les deux dans un même dossier (voir « En cas de problème »).

Le backend affiche `Backend prêt.` quand tout répond. Ensuite, ouvrir http://localhost:5173 dans le navigateur.

Pour arrêter : Ctrl+C dans chaque terminal.

Depuis un dossier, `npm start` (ou `pnpm start`) lance la même chose, sans l'installation.

### Pourquoi le backend d'abord

Le frontend lit l'ABI des contrats dans `backend/out/`, produite par `forge build`. Les pages parlent ensuite à anvil et au bundler Alto (vote envoyé par ERC-4337).

### Donner des ETH à des comptes MetaMask

```
npm run backend -- 0xADRESSE1 0xADRESSE2
pnpm backend 0xADRESSE1 0xADRESSE2
```

Chaque adresse reçoit 100 ETH d'anvil au lancement. Les comptes d'anvil eux-mêmes ont déjà 10 000 ETH (leurs clés s'affichent au démarrage, lignes `[anvil]`). La page ajoute le réseau anvil (Chain ID 31337) dans MetaMask toute seule.

### L'état d'anvil est gardé

anvil enregistre son état dans `backend/anvil-etat.json` en s'arrêtant (Semaphore, votes, soldes). Au prochain lancement, tout est retrouvé. Pour repartir d'une blockchain vide : arrêter le backend, supprimer ce fichier, relancer.

## Tests

| Tests | Commande | Besoin |
|---|---|---|
| Contrats (100 tests, 1 ignoré) | `npm run test:backend` | rien |
| Services de la page (14 tests) | `npm run test:frontend` | dépendances installées |
| Parcours complets dans un navigateur (7 tests) | dans `frontend/` : `npx playwright install chromium`, puis `npm run test:pages` | backend lancé |
| Script d'élection simulée (9 tests) | dans `backend/` : `node --test js/election-simulee.test.mjs` | dépendances installées |

Tous ces tests, et les tests de bout en bout avec le bundler, tournent aussi sur GitHub à chaque envoi (`.github/workflows/test.yml`).

## Version Sepolia sur son ordinateur

Elle demande une clé gratuite du bundler Pimlico (https://dashboard.pimlico.io), placée dans `frontend/.env.sepolia.local` :

```
VITE_PIMLICO_CLE=pim_...
```

Puis, dans `frontend/` : `npm run dev:sepolia`.

## Les commandes de chaque dossier

| Dossier | Commande | Rôle |
|---|---|---|
| `backend/` | `npm start` | Tout le backend, sans l'installation |
| `backend/` | `npm run build` | `forge build` |
| `backend/` | `npm test` | Tests des contrats (`forge test`) |
| `backend/` | `npm run fmt` | `forge fmt`, à faire avant chaque commit (le CI vérifie) |
| `frontend/` | `npm start` | Les pages, sans l'installation |
| `frontend/` | `npm run types` | Vérification des types (vue-tsc) |
| `frontend/` | `npm run build` | Types, puis version à mettre en ligne (`frontend/dist/`) |
| `frontend/` | `npm test` | Tests des services, sans navigateur |
| `frontend/` | `npm run test:pages` | Tests des pages avec Playwright (backend lancé) |

Avec pnpm, remplacer `npm run` par `pnpm` (ex. `pnpm test:pages`).

À la racine : `npm run test:backend` et `npm run test:frontend` lancent les tests sans service à démarrer (après un premier lancement, qui installe les dépendances).

## En cas de problème

| Message | Cause | Solution |
|---|---|---|
| `« forge » introuvable` | Foundry pas installé | `curl -L https://foundry.paradigm.xyz \| bash`, puis `foundryup`, puis rouvrir le terminal |
| `ABI absente (backend/out/)` au lancement du frontend | Backend jamais compilé | Lancer le backend d'abord (`npm run backend` ou `pnpm backend`) |
| Erreurs étranges de modules, après un essai avec npm puis pnpm | Les deux outils ont écrit dans le même `node_modules` | Supprimer `backend/node_modules` et `frontend/node_modules`, relancer avec un seul outil |
| `dépendances absentes` | `npm start` lancé dans `backend/` sans installation | Lancer depuis la racine (`npm run backend` ou `pnpm backend`) |
| `Port 5173 is already in use`, ou anvil réutilisé sans le vouloir | Un ancien lancement tourne encore | Le fermer (Ctrl+C dans son terminal) |
| `Semaphore n'est pas à 0x9fE4…` | anvil avait déjà servi avant le déploiement | Arrêter, supprimer `backend/anvil-etat.json`, relancer |
| MetaMask : `nonce too high` | anvil a été remis à zéro, MetaMask se souvient de l'ancien | MetaMask, Paramètres, Avancé : « Effacer les données de l'onglet Activité » |
| Page du vote : identité « périmée » | anvil remis à zéro, les secrets du navigateur sont anciens | En bas de la page du vote : « Données gardées dans ce navigateur », Effacer |

## Plus de détails

- [backend/README.md](backend/README.md) : contrats, scripts, ce que fait `npm run dev` étape par étape.
- [frontend/README.md](frontend/README.md) : les modules des pages, TypeScript, l'anonymat dans le navigateur, les tests.
