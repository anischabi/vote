// VoteAnonyme : scénario complet sur anvil, sans interface. Chaque étape deviendra un bouton du frontend.
// Avant : anvil lancé, puis script/DeploySemaphore.s.sol déployé (--broadcast), puis forge build.
// Lancer depuis le dossier backend/ : node js/scenario.mjs

import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, createTestClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { Identity, Group, generateProof } from "@semaphore-protocol/core";

// Adresse affichée par DeploySemaphore.s.sol (la même à chaque anvil neuf).
const SEMAPHORE = "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0";

// ABI et code compilé, produits par Foundry (forge build).
const artefact = JSON.parse(readFileSync("out/VoteAnonyme.sol/VoteAnonyme.json", "utf8"));
const abi = artefact.abi;
const abiSemaphore = JSON.parse(readFileSync("out/Semaphore.sol/Semaphore.json", "utf8")).abi;

// ---------- Connexion à anvil ----------
// Clés publiques d'anvil : à ne jamais utiliser sur un vrai réseau.
const transport = http("http://localhost:8545");
const lecteur = createPublicClient({ chain: foundry, transport });
// testClient : commandes spéciales d'anvil (avancer l'horloge).
const horloge = createTestClient({ chain: foundry, mode: "anvil", transport });

function compte(cle) {
    return createWalletClient({ account: privateKeyToAccount(cle), chain: foundry, transport });
}
const organisateur = compte("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"); // compte 0
const alice = compte("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"); // compte 1
const bob = compte("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a"); // compte 2
const carol = compte("0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6"); // compte 3
const dave = compte("0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a"); // compte 4 : ne s'inscrira pas
// Les 2es comptes qui envoient les votes (aucun lien avec les adresses d'inscription).
const alice2 = compte("0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba"); // compte 5
const bob2 = compte("0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e"); // compte 6
const carol2 = compte("0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356"); // compte 7

let VOTE; // adresse de VoteAnonyme, connue après le déploiement

// Envoie une transaction à VoteAnonyme, attend le bloc, affiche le gas.
async function envoyer(qui, nom, fonction, args) {
    const hash = await qui.writeContract({ address: VOTE, abi, functionName: fonction, args });
    const recu = await lecteur.waitForTransactionReceipt({ hash });
    console.log(`  ${fonction} par ${nom} : gas ${recu.gasUsed}`);
    return recu;
}
function lire(fonction, args = []) {
    return lecteur.readContract({ address: VOTE, abi, functionName: fonction, args });
}

// ---------- 1. Création, par l'organisateur (page « Organiser un vote ») ----------
console.log("\n1. Création");

const adresses = [alice, bob, carol, dave].map((c) => c.account.address);
// Arbre des adresses, format standard d'OpenZeppelin : le même que VoteAnonyme.feuille().
const arbre = StandardMerkleTree.of(
    adresses.map((a) => [a]),
    ["address"]
);
console.log("  Racine des adresses :", arbre.root);

// Le vote ouvre dans 1 h et dure 1 h (heure d'anvil).
const maintenant = (await lecteur.getBlock()).timestamp;
const dateDebut = maintenant + 3600n;
const dateFin = dateDebut + 3600n;

const hashDeploiement = await organisateur.deployContract({
    abi,
    bytecode: artefact.bytecode.object,
    args: [SEMAPHORE, "Vote de démonstration (partie 1)", dateDebut, dateFin, ["Oui", "Non"], arbre.root]
});
const recuDeploiement = await lecteur.waitForTransactionReceipt({ hash: hashDeploiement });
VOTE = recuDeploiement.contractAddress;
console.log(`  VoteAnonyme déployé à ${VOTE} : gas ${recuDeploiement.gasUsed}`);
const GROUPE = await lire("GROUPE");
console.log("  Groupe Semaphore (et scope) :", GROUPE);

await envoyer(organisateur, "l'organisateur", "publierAdresses", [adresses]);

// ---------- 2. Inscription (page des votants), avant dateDebut ----------
console.log("\n2. Inscription");

// Comme le fera la page : relire la liste publiée et vérifier qu'elle correspond à la racine du contrat.
const publications = await lecteur.getContractEvents({ address: VOTE, abi, eventName: "ListeVotants", fromBlock: 0n });
const listeLue = publications.flatMap((e) => e.args.adresses);
const arbreLu = StandardMerkleTree.of(
    listeLue.map((a) => [a]),
    ["address"]
);
console.log("  Liste publiée conforme à la racine du contrat ?", arbreLu.root === (await lire("RACINE_ADRESSES")));

// Même feuille en JS et en Solidity ? (sinon aucun chemin ne serait accepté)
console.log("  Feuille d'Alice identique JS / contrat ?", arbre.leafHash([adresses[0]]) === (await lire("feuille", [adresses[0]])));

// Chaque votant crée son identité (secret aléatoire, gardé chez lui) et s'inscrit depuis son adresse.
const votants = [
    { nom: "Alice", inscription: alice, envoi: alice2, nomEnvoi: "alice2", choix: 0 },
    { nom: "Bob", inscription: bob, envoi: bob2, nomEnvoi: "bob2", choix: 1 },
    { nom: "Carol", inscription: carol, envoi: carol2, nomEnvoi: "carol2", choix: 0 }
];
for (const v of votants) {
    v.identite = new Identity();
    const chemin = arbreLu.getProof([v.inscription.account.address]);
    await envoyer(v.inscription, v.nom, "inscrire", [v.identite.commitment, chemin]);
}

// ---------- 3. On avance l'horloge d'anvil jusqu'à l'ouverture du vote ----------
console.log("\n3. Ouverture du vote (horloge d'anvil avancée de 1 h)");
await horloge.increaseTime({ seconds: 3600 });
await horloge.mine({ blocks: 1 });

// ---------- 4. Vote (page des votants), depuis un autre compte ----------
console.log("\n4. Vote");

// Comme le fera la page : reconstruire le groupe à partir des inscriptions, dans l'ordre.
const inscriptions = await lecteur.getContractEvents({ address: VOTE, abi, eventName: "Inscrit", fromBlock: 0n });
const groupe = new Group(inscriptions.map((e) => e.args.empreinte));
const racineSemaphore = await lecteur.readContract({
    address: SEMAPHORE,
    abi: abiSemaphore,
    functionName: "getMerkleTreeRoot",
    args: [GROUPE]
});
console.log("  Groupe reconstruit identique à celui de Semaphore ?", groupe.root === racineSemaphore);

for (const v of votants) {
    const preuve = await generateProof(v.identite, groupe, v.choix, GROUPE);
    await envoyer(v.envoi, `${v.nomEnvoi} (pour ${v.nom})`, "voter", [
        {
            merkleTreeDepth: BigInt(preuve.merkleTreeDepth),
            merkleTreeRoot: BigInt(preuve.merkleTreeRoot),
            nullifier: BigInt(preuve.nullifier),
            message: BigInt(preuve.message),
            scope: BigInt(preuve.scope),
            points: preuve.points.map(BigInt)
        }
    ]);
}

// ---------- 5. Résultats, par n'importe qui ----------
console.log("\n5. Résultats");
console.log("  resultats() :", await lire("resultats"), "(Oui, Non)");

// Ce que tout le monde voit des votes : l'option et le nullifier, aucune adresse.
const votes = await lecteur.getContractEvents({ address: VOTE, abi, eventName: "AVote", fromBlock: 0n });
for (const e of votes) {
    console.log(`  AVote : option ${e.args.option}, nullifier ${e.args.nullifier.toString().slice(0, 12)}…`);
}

// La bibliothèque de preuve laisse des calculs en arrière-plan : on arrête Node nous-mêmes.
process.exit(0);
