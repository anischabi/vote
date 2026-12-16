# Frontend

Les pages du vote (organiser un vote, s'inscrire, voter, résultats), en **Vue 3** et **TypeScript** (strict), découpées en **modules**.

## Lancer

À la racine : `npm run frontend` (ou `pnpm frontend`), **après le backend** (voir le README de la racine). Depuis `frontend/`, `npm start` fait la même chose sans l'installation.

| Étape | Ce qui se passe |
|---|---|
| 1 | Installation des dépendances (npm ou pnpm), seulement depuis la racine |
| 2 | Vite vérifie que l'ABI des contrats existe (`backend/out/`, produite par le backend) |
| 3 | Les pages sur http://localhost:5173 |

Le lien d'un vote est de la forme `http://localhost:5173/#/vote/0x…`.

Ce que les pages utilisent du backend :

| Quoi | Où | Réglé dans |
|---|---|---|
| ABI des contrats | `backend/out/` (lue à la construction) | `vite.config.ts` (`@out`) |
| anvil | http://127.0.0.1:8545 | `src/config.ts` (`RESEAU`) |
| Semaphore | `0x9fE4…a6e0` | `src/config.ts` (`SEMAPHORE`) |
| EntryPoint, fabrique | `0xCf7E…0Fc9`, `0xDc64…F6C9` | `src/config.ts` (`ENTRYPOINT`, `FABRIQUE`) |
| Bundler (Alto) | http://127.0.0.1:4337 | `src/config.ts` (`BUNDLER`) |

## Les modules

```
frontend/src/
├── main.ts, App.vue, routeur.ts, config.ts, env.d.ts
├── commun/              format, erreurs lisibles, message de la page, style
└── modules/
    ├── chaine/          lire la blockchain : lecteur, heure, ABI, événements
    ├── portefeuille/    MetaMask : connexion, réseau, compte connecté, en-tête
    ├── accueil/         page d'accueil
    ├── organisation/    page « Organiser » : vérifications V1-V5, racine, déploiement, publication
    ├── vote/            page du vote : état lu sur la chaîne, phase, infos, résultats
    ├── inscription/     inscription (non anonyme)
    ├── anonymat/        secret Semaphore tiré d'une signature, preuve
    └── envoi/           les 3 façons d'envoyer la preuve, vérification du reçu
```

| Module | Fichier | Rôle |
|---|---|---|
| chaine | `client.ts` | Lecteur viem (sans MetaMask), heure de la blockchain |
| chaine | `contrats.ts` | ABI (+ erreurs de Semaphore), lectures, événements, racine du groupe |
| portefeuille | `metamask.ts` | `window.ethereum` : connexion, choix du réseau, changement de compte |
| portefeuille | `useCompte.ts`, `EnteteApp.vue` | Le compte connecté, partagé par toutes les pages |
| organisation | `validation.ts` | V1 à V5 avant tout envoi |
| organisation | `creation.ts` | Racine des adresses, déploiement, liste publiée par paquets |
| vote | `etat.ts`, `phase.ts`, `useVote.ts` | Tout ce que la chaîne dit d'un vote |
| inscription | `inscription.ts` | Nouvelle identité, gardée avant l'envoi, puis `inscrire()` |
| anonymat | `secret.ts` | Texte à signer (figé : vote, chaîne, site) ; secret = keccak256(signature). Rien n'est gardé |
| anonymat | `identite.ts` | Signature dans MetaMask → identité → empreinte, fabrication de la preuve |
| envoi | `erc4337.ts`, `args.ts` | Vote envoyé par une UserOperation (clé privée de vote neuve), payé par le paymaster du lien `?paymaster=` |
| envoi | `verification.ts` | Le reçu contient-il un `AVote` avec notre nullifier ? |

Une page Vue (`Page*.vue`) assemble des composants. Les composants (`<script setup lang="ts">`) appellent des fichiers `.ts` sans Vue (les services). Les services sans réseau sont testés dans Node (`tsx --test`).

## TypeScript

| Fichier | Rôle |
|---|---|
| `tsconfig.json` | Relie les deux parties ci-dessous |
| `tsconfig.app.json` | L'application (`src/`), mode strict, avec `noUncheckedIndexedAccess` |
| `tsconfig.node.json` | Configs de Vite et Playwright, tests |
| `src/env.d.ts` | `window.ethereum` (type `EIP1193Provider` de viem) |
| `package.json` | Dépendances et commandes du frontend, `"type": "module"` |
| `pnpm-workspace.yaml` | Pour pnpm seulement : autorise le script d'installation d'esbuild |

Les types du domaine sont dans les modules : `EtatVote`, `Inscrit`, `Phase` (`vote/types.ts`), `Preuve` (`envoi/args.ts`).

Les ABI viennent des JSON de `forge build` : TypeScript ne connaît pas les noms des fonctions, donc le type de chaque valeur lue est donné à l'appel (`lireVote<bigint>(vote, "DATE_DEBUT")`).

```
npm run types             # vérification des types (vue-tsc), aussi faite par npm run build
```

## L'anonymat : ce qui vient du challenge Speedrun Ethereum

Référence : [speedrunethereum.com/challenge/zk-voting](https://speedrunethereum.com/challenge/zk-voting), citée dans la doc du projet.

| Recommandation du challenge | Dans ce frontend |
|---|---|
| Ne jamais voter depuis l'adresse d'inscription | Le vote part toujours d'un compte de vote neuf (ERC-4337) : aucune adresse du votant ne l'envoie |
| Ne jamais alimenter le compte de vote depuis l'adresse d'inscription | Le compte de vote ne reçoit jamais d'ETH : le paymaster du vote paie |
| Paymaster sur un vrai réseau | Fait (ERC-4337) : VotePaymaster.sol, déployé par la page « Organiser » avec le dépôt |
| Montrer la taille du groupe | Nombre d'inscrits affiché dans les informations du vote |
| Secret dans `localStorage` = sensible | Plus de secret stocké : il est recalculé à partir d'une signature du votant (même texte, même compte = même secret). Voter exige donc la clé privée du votant, sur n'importe quel navigateur |
| Période d'inscription séparée | Déjà imposée par le contrat (I1, R4) |
| Le bundler ne voit pas le secret | Il reçoit seulement la UserOperation (preuve ZK, aucune adresse du votant). Test : aucune requête de la page ne contient la signature, et rien n'est gardé dans le navigateur |
| Adresse IP (non traitée par le challenge) | Le bundler la voit au moment du vote. `ARTEFACTS_ZK` (config.ts) permet de servir soi-même les fichiers du circuit, au lieu de les demander à snark-artifacts.pse.dev au moment du vote |

## Tests

```
npm test                  # services (TypeScript, via tsx) : V1-V5, dépôt, phases, texte signé et secret, arguments (8 tests)
npm run test:pages        # pages, Playwright avec un faux MetaMask (tests-pages/faux-metamask.ts) (5 tests)
```

Les tests de pages ont besoin du backend lancé (anvil, Semaphore, EntryPoint, Alto). Playwright démarre lui-même Vite. Deux réglages facultatifs :

- `CHROME=/usr/bin/google-chrome` : utiliser un Chrome déjà installé.
- `ARTEFACTS_ZK=dossier` : servir les fichiers du circuit depuis ce dossier (machine sans accès à snark-artifacts.pse.dev). Le dossier se récupère avec `npm pack @zk-kit/semaphore-artifacts@4.13.0`.

| Test | Vérifie |
|---|---|
| création | déploiement, liste publiée, lien, « Anonymat faible » à 0 inscrit |
| V3 | une seule option refusée, aucune transaction |
| I2 | compte hors liste : pas de bouton d'inscription |
| inscription par signature | le compte est inscrit, et rien n'est gardé dans le navigateur |
| erc4337 | vote qui ouvre dans 30 s (heure réelle), Alice et Bob inscrits par signature ; sur un AUTRE navigateur, un compte non inscrit ne peut pas voter, puis Alice vote Oui (sa signature redonne son identité) ; Bob vote Non ; votes envoyés par Alto, dépôt du paymaster en baisse ; Alice qui revote : « déjà voté », rien de payé ; **aucune signature dans les requêtes** |
