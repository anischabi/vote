# Backend

Les contrats (Foundry) et les scripts.

```
backend/
├── src/            VoteAnonyme.sol (scrutin), VotePaymaster.sol (contrat payeur), Vote.sol (première version, sans anonymat)
├── test/           tests Foundry (+ test/donnees/ : preuves faites par js/)
├── script/         demarrer.mjs (npm start), déploiements Foundry, preparer-anvil.sh
├── js/             scripts Node : preuves de test, élection simulée, tests de bout en bout
├── lib/forge-std/  bibliothèque de tests Foundry (sous-module git)
├── foundry.toml
└── package.json    dépendances npm (Semaphore, OpenZeppelin, viem) et commandes
```

## Lancer

À la racine : `npm run backend` (ou `pnpm backend`). Depuis `backend/`, `npm run dev` fait la même chose sans l'installation. Les étapes affichées :

| Étape | Ce qui se passe |
|---|---|
| (avant) | installation des dépendances (npm ou pnpm), seulement depuis la racine |
| 1/6 | `forge build` : contrats compilés dans `out/` (sortie affichée seulement en cas d'erreur) |
| 2/6 | anvil lancé avec `anvil-etat.json`, ou réutilisé s'il tourne déjà. Chaîne neuve : 10 000 blocs vides minés (MetaMask se souvient du dernier bloc de l'ancienne chaîne). Horloge remise à l'heure réelle si elle est en retard |
| 3/6 | Semaphore déployé à `0x9fE4…a6e0` s'il n'y est pas encore |
| 4/6 | EntryPoint 0.7 (`0xCf7E…0Fc9`) et SimpleAccountFactory (`0xDc64…F6C9`) déployés s'ils n'y sont pas encore |
| 5/6 | 100 ETH pour chaque adresse donnée : `npm run dev -- 0xADRESSE1 0xADRESSE2` |
| 6/6 | bundler Alto lancé sur http://127.0.0.1:4337 (compte 7 d'anvil, CORS activé pour les pages), ou réutilisé s'il tourne déjà |

Les lignes d'anvil et d'Alto commencent par `[anvil]` et `[alto]`. Ctrl+C arrête les deux, et anvil enregistre son état.

Le script (`script/demarrer.mjs`) n'utilise que Node et Foundry : il marche de la même façon sous Windows, macOS et Linux. Il cherche Foundry dans le PATH, puis dans `~/.foundry/bin`.

`@zk-kit/lean-imt.sol` et `poseidon-solidity` sont des dépendances de Semaphore. Elles sont aussi déclarées ici pour que `forge build` les trouve dans `node_modules/` avec pnpm, qui ne les y met pas sinon.

## Autres commandes

| Commande | Rôle |
|---|---|
| `npm run build` | `forge build` |
| `npm test` | `forge test` |
| `npm run fmt` | `forge fmt` |
| `node js/scenario.mjs` | scénario complet sur anvil, sans interface (backend lancé) |
| `node js/preuves-vote.mjs` | refait `test/donnees/preuves-vote.json` |

## Tests de bout en bout avec le bundler (Alto)

| Fichier | Ce qu'il vérifie |
|---|---|
| `js/partie1.test.mjs` | 4 tests : chacun vote depuis son propre compte |
| `js/erc4337.test.mjs` | 4 tests : votes par UserOperation, envoyés par Alto, payés par le contrat payeur |

Ils demandent une seconde chaîne neuve avec les contrats de test. Les commandes exactes sont dans `.github/workflows/test.yml`.

## Élection simulée

`js/election-simulee.mjs` fait s'inscrire et voter de nombreux votants automatiques et mesure le gas, la latence et le temps de la preuve ZK. Son mode d'emploi est en tête du fichier.
