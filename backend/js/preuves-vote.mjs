// VoteAnonyme : fabriquer les preuves des tests de voter() et les écrire dans
// test/donnees/preuves-vote.json, lu par test/VoteAnonyme.t.sol.
// Lancer depuis le dossier backend/ : node js/preuves-vote.mjs

import { mkdirSync, writeFileSync } from "node:fs";
import { Identity, Group, generateProof } from "@semaphore-protocol/core";

// 1. Identités FIXES : un texte donné produit toujours le même secret,
//    donc les mêmes empreintes et un fichier reproductible.
//    (Secrets de test seulement : un vrai secret doit être aléatoire.)
const alice = new Identity("secret de test alice");
const bob = new Identity("secret de test bob");
const carol = new Identity("secret de test carol");
const dave = new Identity("secret de test dave"); // dans la liste des adresses, mais pas inscrit

// 2. Le groupe : MÊME ORDRE que les inscriptions dans le test (Alice, Bob, Carol).
//    Un autre ordre donnerait une autre racine, et Semaphore refuserait les preuves.
const groupe = new Group([alice.commitment, bob.commitment, carol.commitment]);
console.log("Racine du groupe :", groupe.root);

// Scope = numéro du groupe du vote. Dans les tests, Semaphore est neuf : le groupe est 0.
const SCOPE = 0;
const OUI = 0;
const NON = 1;

// 3. Les preuves. Chaque appel prend environ 0,5 s.
console.time("Temps total");

// Votes valides.
const aliceOui = await generateProof(alice, groupe, OUI, SCOPE);
const bobNon = await generateProof(bob, groupe, NON, SCOPE);

// R6 : bonne preuve, mais pour un autre vote (scope 1). C'est la triche 5 de l'étape 7.
const aliceMauvaisScope = await generateProof(alice, groupe, OUI, 1);

// R3 : option 2, alors qu'il n'y a que 2 options (0 et 1).
const aliceOptionInexistante = await generateProof(alice, groupe, 2, SCOPE);

// R1 : Dave n'est pas inscrit. Pour fabriquer sa preuve, il faut un groupe qui le contient :
//      sa racine n'est pas celle du contrat.
const groupeAvecDave = new Group([alice.commitment, bob.commitment, carol.commitment, dave.commitment]);
const daveNonInscrit = await generateProof(dave, groupeAvecDave, OUI, SCOPE);

console.timeEnd("Temps total");

// 4. Écriture du fichier lu par le test Foundry.
//    Les grands nombres sont écrits en texte : JSON ne sait pas garder 77 chiffres exacts.
const donnees = {
    empreintes: [alice.commitment.toString(), bob.commitment.toString(), carol.commitment.toString()],
    aliceOui,
    bobNon,
    aliceMauvaisScope,
    aliceOptionInexistante,
    daveNonInscrit
};
mkdirSync("test/donnees", { recursive: true });
writeFileSync("test/donnees/preuves-vote.json", JSON.stringify(donnees, null, 2) + "\n");
console.log("Écrit dans test/donnees/preuves-vote.json");

// La bibliothèque de preuve laisse des calculs en arrière-plan : on arrête Node nous-mêmes.
process.exit(0);
