# Frontend

Les pages du vote (organiser un vote, s'inscrire, voter, résultats), en **Vue 3** et **TypeScript** (strict), découpées en **modules**.

## Lancer

À la racine : `npm run frontend` (ou `pnpm frontend`), **après le backend** (voir le README de la racine). Depuis `frontend/`, `npm start` fait la même chose sans l'installation.

| Étape | Ce qui se passe |
|---|---|
| 1 | Installation des dépendances (npm ou pnpm), seulement depuis la racine |
| 2 | Vite vérifie que l'ABI des contrats existe (`backend/out/`, produite par le backend) |
| 3 | Les pages sur http://localhost:5173 |

Les scrutins sont listés dans les pages « Voter » et « Résultats ». La page les retrouve dans les événements de Semaphore, sans serveur.

Les réglages de chaque réseau (adresses, RPC, bundler) sont dans `src/reseaux.ts`. `npm run dev` utilise anvil, `npm run dev:sepolia` utilise Sepolia. L'ABI des contrats est lue dans `backend/out/`.

## Les modules

```
frontend/src/
├── main.ts, App.vue, routeur.ts, config.ts, reseaux.ts, env.d.ts
├── commun/              format, erreurs lisibles, message de la page, style
└── modules/
    ├── chaine/          lire la chaîne : contrats, liste des scrutins, contrat payeur
    ├── portefeuille/    portefeuille : connexion, réseau, compte connecté, en-tête
    ├── accueil/         page d'accueil
    ├── organisation/    page « Organiser » : vérifications, racine, déploiements, dépôt, liste
    ├── vote/            page d'un scrutin : état, phase, ligne du temps, contrôles
    ├── inscription/     inscription gratuite par signature
    ├── anonymat/        secret Semaphore tiré d'une signature, preuve ZK
    ├── envoi/           vote par ERC-4337, vérification du reçu
    └── resultats/       listes des scrutins, résultats, retrait du dépôt
```

Une page Vue (`Page*.vue`) assemble des composants. Les composants appellent des fichiers `.ts` sans Vue (les services), testés dans Node.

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

## L'anonymat

| Règle | Dans la page |
|---|---|
| Ne jamais voter depuis l'adresse d'inscription | Le vote part d'un compte neuf (ERC-4337) |
| Ne jamais alimenter le compte de vote depuis l'adresse d'inscription | Le compte de vote ne reçoit jamais d'ETH, le contrat payeur paie |
| Ne pas garder le secret dans le navigateur | Il est recalculé à partir d'une signature du votant |
| Séparer inscription et vote | Imposé par le contrat |

Le bundler voit l'adresse IP du votant. `ARTEFACTS_ZK` (`src/config.ts`) permet de servir soi-même les fichiers du circuit.

## Tests

```
npm test                  # services (TypeScript, via tsx)  : formulaire, dépôt, phases, secret, contrôles (14 tests)
npm run test:pages        # pages, Playwright avec un faux MetaMask (tests-pages/faux-metamask.ts) (7 tests)
```

Les tests de pages ont besoin du backend lancé (anvil, Semaphore, EntryPoint, Alto). Playwright démarre lui-même Vite. Deux réglages facultatifs :

- `CHROME=/usr/bin/google-chrome` : utiliser un Chrome déjà installé.
- `ARTEFACTS_ZK=dossier` : servir les fichiers du circuit depuis ce dossier (machine sans accès à snark-artifacts.pse.dev). Le dossier se récupère avec `npm pack @zk-kit/semaphore-artifacts@4.13.0`.

| Fichier | Vérifie |
|---|---|
| `organiser.spec.ts` | création complète, ancien nonce du portefeuille, une seule option refusée |
| `inscription.spec.ts` | compte hors liste, inscription gratuite, contrat payeur retrouvé |
| `erc4337.spec.ts` | inscription puis vote envoyés par Alto, second vote refusé, aucune adresse du votant |
