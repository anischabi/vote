// Étape 11 : envoyer un vote par ERC-4337, avec le vrai bundler (Alto), et afficher ce que voit la chaîne.
// Le travail est fait par js/erc4337.mjs (partagé avec les tests js/erc4337.test.mjs).
//
// Avant : terminaux 1 et 2 lancés (bash script/erc4337/1-anvil.sh, bash script/erc4337/2-deployer-et-alto.sh).
// Lancer depuis la racine du projet (ou avec bash script/erc4337/3-voter.sh) :
//   node js/erc4337-vote.mjs                  vote d'Alice (Oui)
//   node js/erc4337-vote.mjs daveNonInscrit   une autre preuve de test/donnees/preuves-vote.json

import { formatEther } from "viem";
import { ouvrirVote, envoyerVote, COMPTE_ALTO } from "./erc4337.mjs";

const cle = process.argv[2] ?? "aliceOui";
await ouvrirVote();
const r = await envoyerVote(cle);

console.log(`Frais maximaux (maxCost) : ${formatEther(r.maxCost)} ETH (plafond du paymaster : 0,01 ETH)`);
console.log("");
console.log(`Vote réussi (success)         : ${r.recu.success}`);
console.log(`Transaction handleOps         : ${r.tx.transactionHash}`);
console.log(`  envoyée par (De)            : ${r.tx.from}  (le bundler, compte 9 d'anvil : ${COMPTE_ALTO})`);
console.log(`  vers                        : ${r.tx.to}  (EntryPoint.sol)`);
console.log(`  gas de la transaction       : ${r.tx.gasUsed}`);
console.log(`Compte de vote créé           : ${r.compteCree ? "oui" : "non"} (${r.compteVote})`);
console.log(
    `Frais payés par le dépôt      : ${formatEther(r.depotAvant - r.depotApres)} ETH (actualGasUsed ${BigInt(r.recu.actualGasUsed)})`,
);
console.log(`Dépôt restant                 : ${formatEther(r.depotApres)} ETH`);
console.log(`Résultats                     : Oui ${r.resultats[0]}, Non ${r.resultats[1]}`);
if (!r.recu.success) console.log(`Raison du refus dans voter()  : ${r.recu.reason ?? "?"} (log UserOperationRevertReason)`);
