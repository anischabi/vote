# Backend

Les contrats (Foundry) et les scripts.

```
backend/
├── src/            contrats : VoteAnonyme.sol (version anonyme), Vote.sol (version simple)
├── test/           tests Foundry (+ test/donnees/ : preuves faites par js/)
├── script/         demarrer.mjs (npm start), déploiements Foundry, preparer-anvil.sh
├── js/             scripts Node : preuves de test, scénario complet sans interface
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

## Tests ERC-4337 avec le vrai bundler (Alto)

| Commande | Ce qu'elle fait |
|---|---|
| `node --test js/partie1.test.mjs` | 4 tests : chacun vote depuis son propre compte (partie 1) |
| `node --test js/erc4337.test.mjs` | 4 tests : votes par UserOperation, envoyés par Alto, payés par le paymaster |

Ils demandent un anvil neuf avec les contrats de test : `bash script/erc4337/1-anvil.sh` puis `bash script/erc4337/2-deployer-et-alto.sh`.
