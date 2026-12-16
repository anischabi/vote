// Essai Semaphore : fabriquer une preuve en JS, l'afficher et l'écrire dans
// test/donnees/preuve.json pour que le test Foundry la lise.
// Lancer depuis le dossier backend/ : node js/preuve.mjs

import { mkdirSync, writeFileSync } from "node:fs";
import { Identity, Group, generateProof, verifyProof } from "@semaphore-protocol/core";

// 1. Trois votants. Chaque identité contient un secret (reste chez le votant)
//    et une empreinte (commitment), qui sera inscrite dans le contrat.
const alice = new Identity();
const bob = new Identity();
const carol = new Identity();

console.log("Empreintes :");
console.log("  alice :", alice.commitment);
console.log("  bob   :", bob.commitment);
console.log("  carol :", carol.commitment);

// 2. Le groupe : l'arbre de Merkle des 3 empreintes, le même que celui du contrat.
const groupe = new Group([alice.commitment, bob.commitment, carol.commitment]);
console.log("Racine de l'arbre :", groupe.root);

// 3. Alice fabrique une preuve : « je suis dans le groupe », sans dire qui elle est.
//    message = son choix de vote ; scope = le numéro du vote (sert au nullifier).
const message = 1;
const scope = 42;

console.time("Temps de la preuve");
const preuve = await generateProof(alice, groupe, message, scope);
console.timeEnd("Temps de la preuve");

console.log("Preuve :", preuve);

// 4. Vérification hors chaîne, pour être sûr avant de l'essayer dans le contrat.
console.log("Preuve valide ?", await verifyProof(preuve));

// 4b. Pour la triche « deux scopes » : une 2e preuve d'Alice, même choix,
//     mais pour un autre numéro de vote (43). Son nullifier sera différent.
const preuveAutreScope = await generateProof(alice, groupe, message, 43);
console.log("Nullifier scope 42 :", preuve.nullifier);
console.log("Nullifier scope 43 :", preuveAutreScope.nullifier);

// 5. Écriture du fichier lu par le test Foundry.
//    Les grands nombres sont écrits en texte : JSON ne sait pas garder 77 chiffres exacts.
const donnees = {
    empreintes: [alice.commitment.toString(), bob.commitment.toString(), carol.commitment.toString()],
    preuve: preuve,
    preuveAutreScope: preuveAutreScope
};
mkdirSync("test/donnees", { recursive: true });
writeFileSync("test/donnees/preuve.json", JSON.stringify(donnees, null, 2) + "\n");
console.log("Écrit dans test/donnees/preuve.json");

// La bibliothèque de preuve laisse des calculs en arrière-plan : on arrête Node nous-mêmes.
process.exit(0);
