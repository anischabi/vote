// Services sans interface (organisation, vote, anonymat, envoi) : npm run test:vue
import { test } from "node:test";
import assert from "node:assert/strict";
import { getAddress, type Address, type Hex } from "viem";
import { validerFormulaire, type EntreeFormulaire } from "../src/modules/organisation/validation";
import { phaseDuVote } from "../src/modules/vote/phase";
import { identiteDepuisSignature, texteASigner } from "../src/modules/anonymat/secret";
import { argsVoter, type Preuve } from "../src/modules/envoi/args";
import { court, depuisChamp, versChamp } from "../src/commun/format";
import { reglagesReseau } from "../src/reseaux";
import { texteErreur } from "../src/commun/erreurs";
import { trouverPaymaster } from "../src/modules/chaine/paymaster";
import { controlesVote } from "../src/modules/vote/controles";
import { proportionsFrise } from "../src/modules/vote/frise";
import { getContractAddress } from "viem";

const ALICE: Address = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const BOB: Address = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
const VOTE: Address = "0xAAAA000000000000000000000000000000000001";
const COUT_MAX = 10n ** 16n; // 0,01 ETH, comme src/config.ts
const base: EntreeFormulaire = {
    titre: "Élection du comité",
    dateDebut: 2000n,
    dateFin: 3000n,
    options: ["Oui", "Non"],
    texteAdresses: `${ALICE}\n${BOB}`,
    maintenant: 1000n,
    texteDepot: "1",
    coutMax: COUT_MAX
};

// ---------- organisation : V1 à V5 ----------
test("formulaire valide : options nettoyées, adresses au même format", () => {
    const r = validerFormulaire({ ...base, options: [" Oui ", "", "Non"], texteAdresses: `${ALICE.toLowerCase()}\n\n${BOB}` });
    assert.deepEqual(r.options, ["Oui", "Non"]);
    assert.equal(validerFormulaire({ ...base, titre: "  Élection du comité  " }).titre, "Élection du comité");
    assert.deepEqual(r.adresses, [ALICE, BOB]);
});

test("V1 à V6 : chaque règle a son message", () => {
    assert.throws(() => validerFormulaire({ ...base, dateFin: 2000n }), /V1/);
    assert.throws(() => validerFormulaire({ ...base, maintenant: 2000n }), /V2/);
    assert.throws(() => validerFormulaire({ ...base, options: ["Oui", " "] }), /V3/);
    assert.throws(() => validerFormulaire({ ...base, texteAdresses: "\n" }), /V4/);
    assert.throws(() => validerFormulaire({ ...base, texteAdresses: `${ALICE}\n${ALICE.toLowerCase()}` }), /V5/);
    assert.throws(() => validerFormulaire({ ...base, texteAdresses: "0x1234" }), /adresse est invalide/);
    assert.throws(() => validerFormulaire({ ...base, titre: "   " }), /V6/);
});

test("dépôt : en ETH (point ou virgule), au moins le coût max d'un vote", () => {
    assert.equal(validerFormulaire(base).depot, 10n ** 18n);
    assert.equal(validerFormulaire({ ...base, texteDepot: "0,5" }).depot, 5n * 10n ** 17n);
    assert.equal(validerFormulaire({ ...base, texteDepot: "0.01" }).depot, COUT_MAX);
    assert.throws(() => validerFormulaire({ ...base, texteDepot: "0.009" }), /dépôt est trop petit/);
    assert.throws(() => validerFormulaire({ ...base, texteDepot: "abc" }), /dépôt est invalide/);
});

// ---------- vote : phases, comme le contrat (début inclus, fin exclue) ----------
test("phase : inscription, vote, fermé", () => {
    assert.equal(phaseDuVote(1999n, 2000n, 3000n), "inscription");
    assert.equal(phaseDuVote(2000n, 2000n, 3000n), "vote");
    assert.equal(phaseDuVote(2999n, 2000n, 3000n), "vote");
    assert.equal(phaseDuVote(3000n, 2000n, 3000n), "ferme");
});

// ---------- anonymat : le secret tiré d'une signature ----------
const VOTE2: Address = "0xBBBB000000000000000000000000000000000002";
const SIGNATURE: Hex = `0x${"ab".repeat(65)}`;
const AUTRE_SIGNATURE: Hex = `0x${"cd".repeat(65)}`;

test("texte à signer : figé, propre au vote, à la chaîne et au site", () => {
    const texte = texteASigner(VOTE, 31337, "localhost:5173");
    assert.equal(texte, texteASigner(VOTE.toLowerCase() as Address, 31337, "localhost:5173")); // même vote, autre écriture
    assert.ok(texte.includes(getAddress(VOTE))); // adresse écrite toujours de la même façon
    assert.match(texte, /31337/);
    assert.match(texte, /localhost:5173/);
    assert.notEqual(texte, texteASigner(VOTE2, 31337, "localhost:5173"));
    assert.notEqual(texte, texteASigner(VOTE, 11155111, "localhost:5173"));
    assert.notEqual(texte, texteASigner(VOTE, 31337, "vote.exemple.ca"));
});

test("secret : la même signature redonne la même empreinte, une autre signature en donne une autre", () => {
    const empreinte = identiteDepuisSignature(SIGNATURE).commitment;
    assert.equal(identiteDepuisSignature(SIGNATURE).commitment, empreinte);
    assert.notEqual(identiteDepuisSignature(AUTRE_SIGNATURE).commitment, empreinte);
});

// ---------- envoi : ce que reçoit le contrat ----------
const preuve: Preuve = { merkleTreeDepth: 1, merkleTreeRoot: "12", nullifier: "34", message: "0", scope: "5", points: ["1", "2", "3", "4", "5", "6", "7", "8"] };

test("argsVoter : tout en bigint", () => {
    const [p] = argsVoter(preuve);
    assert.equal(p.nullifier, 34n);
    assert.equal(p.points.length, 8);
    assert.ok(p.points.every((x) => typeof x === "bigint"));
});

// ---------- commun ----------
test("format : adresse courte, aller-retour du champ de date", () => {
    assert.equal(court(ALICE), "0x7099…79C8");
    assert.equal(depuisChamp(versChamp(1_800_000_000n)), 1_800_000_000n);
});

// ---------- réseau ----------
test("réseau : le mode normal donne anvil", () => {
    const r = reglagesReseau("development");
    assert.equal(r.reseau.id, 31337);
    assert.equal(r.nom, "Anvil");
    assert.equal(r.blocDepart, 0n);
    assert.equal(r.depotDefaut, "1");
    assert.equal(r.coutMax, "0.01");
    assert.equal(r.preVerificationGas, 100_000n);
    assert.equal(r.estimerGas, false); // anvil : limites fixes (Alto estime trop haut)
    assert.equal(r.rpc, "http://127.0.0.1:8545");
    assert.equal(r.attenteRecu.premiere, 0); // anvil : blocs instantanés, on demande tout de suite
    assert.equal(r.bundler, "http://127.0.0.1:4337");
});

test("réseau : le mode sepolia donne Sepolia et Pimlico, et exige la clé", () => {
    const r = reglagesReseau("sepolia", "pim_essai");
    assert.equal(r.reseau.id, 11155111);
    assert.equal(r.nom, "Sepolia");
    assert.ok(r.blocDepart > 0n); // pas tout l'historique de Sepolia
    assert.equal(r.depotDefaut, "0.002");
    assert.equal(r.coutMax, "0.001"); // dépôt par défaut ≥ coutMax
    assert.ok(r.preVerificationGas >= 328_488n);
    assert.equal(r.estimerGas, true); // Sepolia : estimation par Pimlico (sinon AA13 initCode failed or OOG) // minimum exigé par Pimlico sur Sepolia (EIP-8037), 2026-11-30
    assert.equal(r.rpc, "https://ethereum-sepolia-rpc.publicnode.com"); // 50 000 blocs par lecture d'événements
    // Sepolia : rien avant 10 s (un bloc ~12 s), puis toutes les 2 s, et jamais plus que le maximum.
    assert.deepEqual(r.attenteRecu, { premiere: 10_000, intervalle: 2_000, maximum: 120_000 });
    assert.equal(r.entryPoint, "0x0000000071727De22E5E9d8BAf0edAc6f37da032");
    assert.equal(r.bundler, "https://api.pimlico.io/v2/sepolia/rpc?apikey=pim_essai");
    assert.throws(() => reglagesReseau("sepolia"), /Clé Pimlico absente/);
});

test("erreur du portefeuille en simple objet : le message est lisible, pas [object Object]", () => {
    assert.equal(texteErreur({ code: -32603, message: "Internal error" }), "Internal error (code -32603)");
    assert.match(texteErreur({ code: -32002, message: "Request already pending" }), /attend déjà dans le portefeuille/);
    assert.equal(texteErreur({ code: 4001, message: "User rejected the request." }), "Refusé dans le portefeuille.");
    assert.equal(texteErreur({ autre: 1 }), '{"autre":1}');
    assert.match(texteErreur({ code: 4100, message: "The requested method and/or account has not been authorized by the user." }), /pas autorisé pour ce site/);
});

// ---------- paymaster retrouvé ----------
test("paymaster : le contrat déployé juste après le vote, par le même organisateur", () => {
    const organisateur: Address = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"; // compte 0 d'anvil
    // Valeur connue : le 1er contrat déployé par le compte 0 d'anvil (nonce 0).
    assert.equal(getContractAddress({ from: organisateur, nonce: 0n }), "0x5FbDB2315678afecb367f032d93F642f64180aa3");
    const vote = getContractAddress({ from: organisateur, nonce: 41n });
    assert.equal(trouverPaymaster(vote, organisateur, 50), getContractAddress({ from: organisateur, nonce: 42n }));
    // Un autre organisateur, ou un vote déployé après le nombre de transactions donné : non trouvé.
    assert.equal(trouverPaymaster(vote, BOB, 50), null);
    assert.equal(trouverPaymaster(vote, organisateur, 41), null);
});

// ---------- contrôles de la page Résultats ----------
test("contrôles : un vote correct passe tout, un double nullifier ou un total faux est signalé", () => {
    const tx = "0x01" as Hex;
    const correct = {
        listeConforme: true,
        liste: [ALICE, BOB],
        inscrits: [{ votant: ALICE, empreinte: 1n, transaction: tx }, { votant: BOB, empreinte: 2n, transaction: tx }],
        votes: [{ option: 0n, nullifier: 10n, transaction: tx }, { option: 1n, nullifier: 11n, transaction: tx }],
        resultats: [1n, 1n]
    };
    assert.ok(controlesVote(correct).every((c) => c.ok));

    const doubleVote = { ...correct, votes: [correct.votes[0]!, { ...correct.votes[1]!, nullifier: 10n }] };
    assert.equal(controlesVote(doubleVote).filter((c) => !c.ok).length, 1);
    const totalFaux = { ...correct, resultats: [2n, 1n] };
    assert.ok(controlesVote(totalFaux).some((c) => !c.ok && c.texte.includes("total")));
    const intrus = { ...correct, inscrits: [{ votant: VOTE, empreinte: 3n, transaction: tx }] };
    assert.ok(controlesVote(intrus).some((c) => !c.ok && c.texte.includes("adresse autorisée")));
});

// ---------- ligne du temps à l'échelle ----------
test("frise : segments à l'échelle, repère au bon endroit, minimum lisible", () => {
    // Inscription 1 h (0 -> 3600), vote 3 h (3600 -> 14400) : le vote est 3 fois plus large.
    const f = proportionsFrise(0n, 3600n, 14400n, 1800n);
    assert.ok(Math.abs(f.largeurs[1] / f.largeurs[0] - 3) < 1e-9);
    assert.equal(f.largeurs[0] + f.largeurs[1] + f.largeurs[2], 100);
    assert.ok(Math.abs(f.repere - f.largeurs[0] / 2) < 1e-9); // à mi-inscription
    // Au milieu du vote, puis vote fermé (milieu de la clôture).
    assert.ok(Math.abs(proportionsFrise(0n, 3600n, 14400n, 9000n).repere - (f.largeurs[0] + f.largeurs[1] / 2)) < 1e-9);
    assert.equal(proportionsFrise(0n, 3600n, 14400n, 20000n).repere, 100 - 15 / 2);
    // Inscription très courte : le segment garde au moins 15 %.
    assert.equal(proportionsFrise(3590n, 3600n, 100000n, 3595n).largeurs[0], 15);
});
