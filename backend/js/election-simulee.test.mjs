// Tests sans réseau des outils de l'élection simulée : node --test js/election-simulee.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { getContractAddress } from "viem";
import { creerDisjoncteur, enParallele, minimumDemande, nommerErreur, plafondPrix, refusTemporaire, statistiques, texteASigner, trouverPaymaster } from "./election-outils.mjs";

test("texte à signer : propre au vote et à la chaîne, site « election-simulee »", () => {
    const t = texteASigner("0x0000000000000000000000000000000000000001", 11155111);
    assert.match(t, /0x0000000000000000000000000000000000000001 sur la chaîne 11155111/);
    assert.match(t, /election-simulee/);
    assert.notEqual(t, texteASigner("0x0000000000000000000000000000000000000002", 11155111));
});

test("paymaster : le contrat créé juste après le vote par le même organisateur", () => {
    const org = "0x35d9d174624C7D0E87270772bb292b9B02F4b10d";
    const vote = getContractAddress({ from: org, nonce: 2n });
    assert.equal(trouverPaymaster(vote, org, 5), getContractAddress({ from: org, nonce: 3n }));
    assert.equal(trouverPaymaster(vote, org, 2), null);
});

test("minimum de preVerificationGas lu dans le refus du bundler (EIP-8037, Sepolia)", () => {
    const refus = "preVerificationGas is not enough to pay for the EIP-8037 state gas reservoir, required: 733064, got: 500000";
    assert.equal(minimumDemande(refus), 733064n);
    assert.equal(minimumDemande("AA33 reverted"), null);
});

test("statistiques : moyenne, minimum, maximum", () => {
    assert.deepEqual(statistiques([1, 2, 3]), { nombre: 3, moyenne: 2, min: 1, max: 3 });
    assert.equal(statistiques([]), null);
});

test("en parallèle : tout est fait, jamais plus que la limite à la fois", async () => {
    let enCours = 0, max = 0;
    const faits = [];
    await enParallele([1, 2, 3, 4, 5, 6, 7], 3, async (x) => {
        enCours++; max = Math.max(max, enCours);
        await new Promise((r) => setTimeout(r, 5));
        faits.push(x);
        enCours--;
    });
    assert.deepEqual(faits.sort(), [1, 2, 3, 4, 5, 6, 7]);
    assert.ok(max <= 3);
});

test("refus temporaire du bundler : on réessaie, pas pour une vraie erreur", () => {
    assert.equal(refusTemporaire("paymaster 0x01 is unstaked and has too many ops in mempool"), true);
    assert.equal(refusTemporaire("429 Too Many Requests"), true);
    assert.equal(refusTemporaire("AA33 reverted"), false);
});

test("erreur du paymaster nommée", () => {
    assert.equal(nommerErreur("AA33 reverted 0x8e75ec9e"), "AA33 reverted 0x8e75ec9e (CoutTropEleve)");
});

test("plafond de prix : le dépôt doit couvrir toutes les opérations restantes avec une marge de 3", () => {
    // 1 ETH, 1 000 opérations de 1,6 M gas, marge 3 : 1e18 / (1000 × 1,6e6 × 3) = 208 333 333 wei par gas
    assert.equal(plafondPrix({ depot: 10n ** 18n, restantes: 1000 }), 208333333n);
    // moins d'opérations restantes : le plafond monte
    assert.ok(plafondPrix({ depot: 10n ** 18n, restantes: 10 }) > plafondPrix({ depot: 10n ** 18n, restantes: 1000 }));
    // dépôt vide : plafond nul, le script attend
    assert.equal(plafondPrix({ depot: 0n, restantes: 5 }), 0n);
});

test("disjoncteur : s'ouvre après 5 échecs d'affilée, un succès remet à zéro", () => {
    const d = creerDisjoncteur(5);
    for (let i = 0; i < 4; i++) d.echec();
    assert.equal(d.ouvert, false);
    d.succes();
    for (let i = 0; i < 4; i++) d.echec();
    assert.equal(d.ouvert, false);
    d.echec();
    assert.equal(d.ouvert, true);
});
