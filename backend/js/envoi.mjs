// Étape 7, option B : envoyer une vraie preuve à Semaphore déployé sur anvil.
// Avant : anvil lancé, puis script/DeploySemaphore.s.sol déployé (--broadcast).
// Lancer depuis le dossier backend/ : node js/envoi.mjs

import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http, parseEventLogs } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import { Identity, Group, generateProof } from "@semaphore-protocol/core";

// Adresse affichée par DeploySemaphore.s.sol (la même à chaque anvil neuf).
const SEMAPHORE = "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0";

// L'ABI (la liste des fonctions de Semaphore), produite par Foundry à la compilation.
const abi = JSON.parse(readFileSync("out/Semaphore.sol/Semaphore.json", "utf8")).abi;

// 1. Connexion à anvil. Clés publiques d'anvil : à ne jamais utiliser sur un vrai réseau.
const transport = http("http://localhost:8545");
const lecteur = createPublicClient({ chain: foundry, transport });
const admin = createWalletClient({
    account: privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"), // compte 0
    chain: foundry,
    transport
});
const transporteur = createWalletClient({
    account: privateKeyToAccount("0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a"), // compte 4
    chain: foundry,
    transport
});

// Envoie une transaction, attend qu'elle soit dans un bloc, affiche bloc et gas.
async function envoyer(compte, fonction, args) {
    const hash = await compte.writeContract({ address: SEMAPHORE, abi, functionName: fonction, args });
    const recu = await lecteur.waitForTransactionReceipt({ hash });
    console.log(`${fonction} : bloc ${recu.blockNumber}, gas ${recu.gasUsed}, envoyé par ${compte.account.address}`);
    return recu;
}

// 2. L'admin crée un groupe. Son numéro est lu dans l'événement GroupCreated.
const recuGroupe = await envoyer(admin, "createGroup", []);
const groupe = parseEventLogs({ abi, logs: recuGroupe.logs, eventName: "GroupCreated" })[0].args.groupId;
console.log("Groupe :", groupe);

// 3. Trois votants ; l'admin inscrit leurs empreintes.
const alice = new Identity();
const bob = new Identity();
const carol = new Identity();
const empreintes = [alice.commitment, bob.commitment, carol.commitment];
await envoyer(admin, "addMembers", [groupe, empreintes]);

const racine = await lecteur.readContract({ address: SEMAPHORE, abi, functionName: "getMerkleTreeRoot", args: [groupe] });
console.log("Racine sur anvil :", racine);

// 4. Alice fabrique sa preuve hors chaîne, avec le même arbre.
const preuve = await generateProof(alice, new Group(empreintes), 1, 42);
console.log("Racine de la preuve :", preuve.merkleTreeRoot);

// 5. Le compte 4 (pas Alice) envoie la preuve.
const recuVote = await envoyer(transporteur, "validateProof", [
    groupe,
    {
        merkleTreeDepth: BigInt(preuve.merkleTreeDepth),
        merkleTreeRoot: BigInt(preuve.merkleTreeRoot),
        nullifier: BigInt(preuve.nullifier),
        message: BigInt(preuve.message),
        scope: BigInt(preuve.scope),
        points: preuve.points.map(BigInt)
    }
]);

// 6. Ce que tout le monde peut lire sur la blockchain.
const evenement = parseEventLogs({ abi, logs: recuVote.logs, eventName: "ProofValidated" })[0].args;
console.log("Événement ProofValidated :", evenement);

// La bibliothèque de preuve laisse des calculs en arrière-plan : on arrête Node nous-mêmes.
process.exit(0);
