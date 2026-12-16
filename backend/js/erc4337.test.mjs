// Tests de l'envoi d'un vote par ERC-4337 avec le vrai bundler (Alto).
// Avant : terminaux 1 et 2 lancés, sur un anvil NEUF (aucun vote encore envoyé) :
//   bash script/erc4337/1-anvil.sh
//   bash script/erc4337/2-deployer-et-alto.sh      (attendre « Alto prêt »)
// Lancer depuis la racine du projet : node --test js/erc4337.test.mjs
// Le vote ouvre 20 secondes après le déploiement (heure réelle) : en pratique, presque aucune attente.
// L'ordre compte : le double vote d'Alice (test 2) suppose que son premier vote (test 1) est passé.

import { test, before } from "node:test";
import assert from "node:assert/strict";
import { toFunctionSelector } from "viem";
import { ouvrirVote, envoyerVote, lireResultats, COMPTE_ALTO } from "./erc4337.mjs";

const silence = () => {};

before(async () => {
    const [oui, non] = await lireResultats();
    assert.equal(oui + non, 0n, "Des votes existent déjà : relancer les terminaux 1 et 2 (anvil neuf).");
    await ouvrirVote(console.log);
});

test("1. Alice vote par ERC-4337 : compté, envoyé par Alto, payé par le dépôt", async () => {
    const r = await envoyerVote("aliceOui", silence);

    assert.equal(r.recu.success, true);
    assert.equal(r.tx.from.toLowerCase(), COMPTE_ALTO.toLowerCase()); // la transaction part du bundler, pas d'Alice
    assert.equal(r.compteCree, true); // le compte de vote est créé par cette UserOperation
    assert.ok(r.depotApres < r.depotAvant); // le dépôt de l'organisation a payé
    assert.deepEqual(r.resultats, [1n, 0n]);
});

test("2. Alice vote une 2e fois : Alto l'envoie, refusé dans voter(), mais payé par le dépôt", async () => {
    const r = await envoyerVote("aliceOui", silence);

    assert.equal(r.recu.success, false);
    assert.equal(r.recu.reason, toFunctionSelector("Semaphore__YouAreUsingTheSameNullifierTwice()"));
    assert.ok(r.depotApres < r.depotAvant); // limite de la décision 2 : le dépôt paie quand même
    assert.deepEqual(r.resultats, [1n, 0n]); // le vote compte une seule fois
});

test("3. Dave, non inscrit, vote : Alto l'envoie, refusé dans voter(), mais payé par le dépôt", async () => {
    const r = await envoyerVote("daveNonInscrit", silence);

    assert.equal(r.recu.success, false);
    assert.equal(r.recu.reason, toFunctionSelector("Semaphore__MerkleTreeRootIsNotPartOfTheGroup()"));
    assert.ok(r.depotApres < r.depotAvant); // n'importe qui peut faire payer le dépôt
    assert.deepEqual(r.resultats, [1n, 0n]);
});

test("4. Bob vote Non par ERC-4337, depuis son propre compte de vote", async () => {
    const r = await envoyerVote("bobNon", silence);

    assert.equal(r.recu.success, true);
    assert.equal(r.tx.from.toLowerCase(), COMPTE_ALTO.toLowerCase());
    assert.deepEqual(r.resultats, [1n, 1n]);
});
