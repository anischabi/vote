// Tests de la partie 1 sur anvil : chaque personne envoie son vote elle-même, depuis son propre compte,
// comme dans la partie 1 du document. Même 4 cas que js/erc4337.test.mjs, pour comparer les deux parties.
// Avant : terminaux 1 et 2 lancés, sur un anvil NEUF (aucun vote encore envoyé) :
//   bash script/erc4337/1-anvil.sh
//   bash script/erc4337/2-deployer-et-alto.sh      (attendre « Alto prêt » : les contrats sont alors déployés)
// Lancer depuis la racine du projet : node --test js/partie1.test.mjs
// Le test garde une photo de l'état d'anvil au départ (evm_snapshot) et la remet à la fin (evm_revert) :
// js/erc4337.test.mjs peut ensuite tourner sur le même anvil, encore neuf.
// L'ordre compte : le double vote d'Alice (test 2) suppose que son premier vote (test 1) est passé.

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createTestClient, createWalletClient, http, BaseError, ContractFunctionRevertedError } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import { chaine, adresses, abiVote, lireResultats } from "./erc4337.mjs";

const ANVIL = process.env.RPC_URL ?? "http://127.0.0.1:8545";
const horloge = createTestClient({ chain: foundry, mode: "anvil", transport: http(ANVIL) });

// L'ABI du vote, avec les erreurs de Semaphore.sol, pour lire le nom de l'erreur d'un refus.
const abiErreursSemaphore = JSON.parse(readFileSync("out/Semaphore.sol/Semaphore.json", "utf8")).abi.filter(
    (x) => x.type === "error",
);
const abi = [...abiVote, ...abiErreursSemaphore];

// Clés publiques d'anvil : à ne jamais utiliser sur un vrai réseau.
function compte(cle) {
    return createWalletClient({ account: privateKeyToAccount(cle), chain: foundry, transport: http(ANVIL) });
}
const alice = compte("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"); // compte 1, inscrite
const bob = compte("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a"); // compte 2, inscrit
const dave = compte("0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a"); // compte 4, pas inscrit

function lirePreuve(cle) {
    const p = JSON.parse(readFileSync("test/donnees/preuves-vote.json", "utf8"))[cle];
    return {
        merkleTreeDepth: BigInt(p.merkleTreeDepth),
        merkleTreeRoot: BigInt(p.merkleTreeRoot),
        nullifier: BigInt(p.nullifier),
        message: BigInt(p.message),
        scope: BigInt(p.scope),
        points: p.points.map(BigInt),
    };
}

// Envoie voter() depuis le compte de la personne. viem estime d'abord le gas : un vote refusé
// est arrêté à cette estimation, avant l'envoi, et la personne ne paie rien.
async function voter(personne, cle) {
    const hash = await personne.writeContract({
        address: adresses.vote,
        abi,
        functionName: "voter",
        args: [lirePreuve(cle)],
    });
    return chaine.waitForTransactionReceipt({ hash });
}

// Nom de l'erreur renvoyée par le contrat (ex. Semaphore__YouAreUsingTheSameNullifierTwice).
function nomErreur(e) {
    const refus = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError) : null;
    return refus?.data?.errorName;
}

let photo;
before(async () => {
    const [oui, non] = await lireResultats();
    assert.equal(oui + non, 0n, "Des votes existent déjà : relancer les terminaux 1 et 2 (anvil neuf).");
    photo = await horloge.snapshot();
    // Ouvrir le vote : seule l'heure d'anvil compte ici (aucun bundler).
    const debut = await chaine.readContract({ address: adresses.vote, abi, functionName: "DATE_DEBUT" });
    if ((await chaine.getBlock()).timestamp < debut) {
        await horloge.setNextBlockTimestamp({ timestamp: debut });
        await horloge.mine({ blocks: 1 });
    }
});

// Remet anvil dans l'état du départ, pour js/erc4337.test.mjs.
after(async () => {
    await horloge.revert({ id: photo });
});

test("1. Alice vote depuis son propre compte : compté, et son adresse est dans la transaction", async () => {
    const recu = await voter(alice, "aliceOui");

    assert.equal(recu.status, "success");
    assert.equal(recu.from.toLowerCase(), alice.account.address.toLowerCase()); // l'adresse d'Alice est visible
    assert.equal(recu.gasUsed, 324_498n); // même coût que dans Foundry (--gas-report de VoteAnonymeTest)
    assert.deepEqual(await lireResultats(), [1n, 0n]);
});

test("2. Alice vote une 2e fois : refusé avant l'envoi, Alice ne paie rien", async () => {
    const solde = await chaine.getBalance({ address: alice.account.address });

    await assert.rejects(voter(alice, "aliceOui"), (e) => nomErreur(e) === "Semaphore__YouAreUsingTheSameNullifierTwice");
    assert.equal(await chaine.getBalance({ address: alice.account.address }), solde);
    assert.deepEqual(await lireResultats(), [1n, 0n]);
});

test("3. Dave, non inscrit, vote : refusé avant l'envoi, Dave ne paie rien", async () => {
    const solde = await chaine.getBalance({ address: dave.account.address });

    await assert.rejects(
        voter(dave, "daveNonInscrit"),
        (e) => nomErreur(e) === "Semaphore__MerkleTreeRootIsNotPartOfTheGroup",
    );
    assert.equal(await chaine.getBalance({ address: dave.account.address }), solde);
    assert.deepEqual(await lireResultats(), [1n, 0n]);
});

test("4. Bob vote Non depuis son propre compte : compté, et son adresse est dans la transaction", async () => {
    const recu = await voter(bob, "bobNon");

    assert.equal(recu.status, "success");
    assert.equal(recu.from.toLowerCase(), bob.account.address.toLowerCase());
    assert.deepEqual(await lireResultats(), [1n, 1n]);
});
