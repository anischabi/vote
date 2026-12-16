// Élection simulée : des votants automatiques s'inscrivent et votent, comme avec la page, et tout est mesuré
// (gas, latence, temps de la preuve ZK). Lancer depuis backend/ :
//
//   RESEAU=sepolia node js/election-simulee.mjs preparer 10 [0xALICE 0xBOB]   crée 10 votants (clés dans
//                                                election-simulee.json) ; les adresses données sont ajoutées à la liste
//   (créer le vote dans la page Organiser, avec les adresses affichées, début dans ~15 min)
//   RESEAU=sepolia node js/election-simulee.mjs inscrire 0xVOTE  inscrit chaque votant (gratuit, par le bundler)
//   RESEAU=sepolia node js/election-simulee.mjs voter 0xVOTE     après l'ouverture : chaque votant vote
//
// RESEAU=anvil (par défaut) : anvil 8545 et Alto 4337 du backend (npm run dev).
// RESEAU=sepolia : RPC publicnode et Pimlico (clé lue dans frontend/.env.sepolia.local, jamais affichée).
// Les mesures s'ajoutent dans election-simulee-resultats.json (une ligne par opération).

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createClient, createPublicClient, encodeFunctionData, getAddress, http, parseAbi } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { foundry, sepolia } from "viem/chains";
import { formatUserOperationRequest, getUserOperationHash } from "viem/account-abstraction";
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { Group, Identity, generateProof } from "@semaphore-protocol/core";
import { keccak256 } from "viem";
import { creerDisjoncteur, enParallele, minimumDemande, plafondPrix, nommerErreur, refusTemporaire, statistiques, texteASigner, trouverPaymaster } from "./election-outils.mjs";

// ---------- Réglages par réseau (mêmes valeurs que frontend/src/reseaux.ts) ----------
const RESEAUX = {
    anvil: {
        chaine: foundry,
        rpc: process.env.RPC ?? "http://127.0.0.1:8545",
        bundler: () => process.env.BUNDLER ?? "http://127.0.0.1:4337",
        semaphore: "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0",
        entryPoint: "0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9",
        fabrique: "0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9",
        blocDepart: 0n,
        preVerificationGas: BigInt(process.env.PRE_VERIFICATION_GAS ?? 100_000),
        attente: { premiere: 0, intervalle: 500, maximum: 30_000 },
    },
    sepolia: {
        chaine: sepolia,
        rpc: "https://ethereum-sepolia-rpc.publicnode.com",
        bundler: () => {
            const env = readFileSync("../frontend/.env.sepolia.local", "utf8");
            const cle = /^VITE_PIMLICO_CLE=(.+)$/m.exec(env)?.[1]?.trim();
            if (!cle) throw new Error("Clé Pimlico absente de frontend/.env.sepolia.local.");
            return `https://api.pimlico.io/v2/sepolia/rpc?apikey=${cle}`;
        },
        semaphore: "0xC10E5102A2Cc077BE3B9740Fc0Ad7e27Ff8E0245",
        entryPoint: "0x0000000071727De22E5E9d8BAf0edAc6f37da032",
        fabrique: "0x91E60e0613810449d098b0b5Ec8b51A0FE8c8985",
        blocDepart: 12_245_000n,
        preVerificationGas: 1_000_000n, // EIP-8037 (voir frontend/src/reseaux.ts)
        attente: { premiere: 10_000, intervalle: 2_000, maximum: 120_000 },
    },
};
const NOM = process.env.RESEAU ?? "anvil";
const R = RESEAUX[NOM];
if (!R) throw new Error(`RESEAU inconnu : ${NOM} (anvil ou sepolia).`);

const FICHIER_VOTANTS = "election-simulee.json";
const FICHIER_RESULTATS = "election-simulee-resultats.json";
const FICHIER_ADRESSES = "election-simulee-adresses.txt";
// Nombre d'opérations envoyées en même temps. Un paymaster sans garantie (« unstaked ») ne peut avoir que
// quelques opérations en attente chez un bundler (ERC-7562) : 4 par défaut.
const PARALLELE = Number(process.env.PARALLELE ?? 4);

// ---------- ABI ----------
const abi = (f) => JSON.parse(readFileSync(f, "utf8")).abi;
const abiVote = abi("out/VoteAnonyme.sol/VoteAnonyme.json");
const abiCompte = abi("out/SimpleAccount.sol/SimpleAccount.json");
const abiFabrique = abi("out/SimpleAccountFactory.sol/SimpleAccountFactory.json");
const abiSemaphore = parseAbi(["function getMerkleTreeRoot(uint256) view returns (uint256)"]);
const abiEntryPoint = parseAbi(["function balanceOf(address) view returns (uint256)"]);
// Opérations qu'il reste à envoyer (sert à calculer le prix maximum acceptable) et arrêt après 5 échecs d'affilée.
const restantes = { n: 1 };
const disjoncteur = creerDisjoncteur(5);

const lecteur = createPublicClient({ chain: R.chaine, transport: http(R.rpc) });
let bundlerClient = null;
const bundler = (methode, params) => {
    bundlerClient ??= createClient({ transport: http(R.bundler()) });
    return bundlerClient.request({ method: methode, params });
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const lire = (vote, fonction, args = []) => lecteur.readContract({ address: vote, abi: abiVote, functionName: fonction, args });
const evenements = (vote, nom) => lecteur.getContractEvents({ address: vote, abi: abiVote, eventName: nom, fromBlock: R.blocDepart });

// ---------- Votants (clés privées, gardées seulement dans election-simulee.json, ignoré par git) ----------
function lireVotants() {
    if (!existsSync(FICHIER_VOTANTS)) throw new Error(`${FICHIER_VOTANTS} absent : lancer d'abord « preparer N ».`);
    const f = JSON.parse(readFileSync(FICHIER_VOTANTS, "utf8"));
    if (f.reseau !== NOM) throw new Error(`${FICHIER_VOTANTS} a été préparé pour ${f.reseau}, pas pour ${NOM}.`);
    return f.cles.map((cle) => privateKeyToAccount(cle));
}

// L'identité Semaphore d'un votant pour ce vote : secret = keccak256(signature du texte), comme la page.
async function identite(votant, vote) {
    return new Identity(keccak256(await votant.signMessage({ message: texteASigner(vote, R.chaine.id) })));
}

// ---------- Envoi d'une UserOperation (même logique que frontend/src/modules/envoi/erc4337.ts) ----------
const LIMITES = { verificationGasLimit: 500_000n, callGasLimit: 600_000n, paymasterVerificationGasLimit: 100_000n, paymasterPostOpGasLimit: 0n };

async function envoyerAppel(vote, paymaster, appel) {
    const proprietaire = privateKeyToAccount(generatePrivateKey()); // clé neuve : compte neuf
    const sender = await lecteur.readContract({ address: R.fabrique, abi: abiFabrique, functionName: "getAddress", args: [proprietaire.address, 0n] });
    // Budget : Pimlico impose un prix minimum (son niveau « slow », qui suit les pourboires récents et peut
    // s'emballer × 2 000 alors que les blocs de Sepolia sont presque vides). On paie ce minimum, jamais plus.
    // S'il dépasse ce que le dépôt permet pour toutes les opérations restantes (plafond), on attend qu'il baisse.
    let prix = await bundler("pimlico_getUserOperationGasPrice", []);
    for (let essai = 0; ; essai++) {
        const depot = await lecteur.readContract({ address: R.entryPoint, abi: abiEntryPoint, functionName: "balanceOf", args: [paymaster] });
        const plafond = plafondPrix({ depot, restantes: restantes.n });
        if (BigInt(prix.slow.maxFeePerGas) <= plafond) break;
        if (essai >= 40) throw new Error(`Prix du gas trop élevé pour le dépôt (${BigInt(prix.slow.maxFeePerGas)} wei > ${plafond} wei) pendant 10 min.`);
        if (essai % 4 === 0) console.log(`   prix du gas ${BigInt(prix.slow.maxFeePerGas)} wei au-dessus du plafond ${plafond} wei (dépôt ${depot} wei, ${restantes.n} opérations restantes) : attente`);
        await pause(15000);
        prix = await bundler("pimlico_getUserOperationGasPrice", []);
    }
    // PRIX_FIXE_WEI : prix imposé (anvil, dont le prix recommandé s'emballe sans effet sur le gas mesuré).
    const maxFee = BigInt(process.env.PRIX_FIXE_WEI ?? prix.slow.maxFeePerGas);
    const maxPourboire = BigInt(process.env.PRIX_FIXE_WEI ?? prix.slow.maxPriorityFeePerGas);
    const userOp = {
        sender,
        nonce: 0n,
        factory: R.fabrique,
        factoryData: encodeFunctionData({ abi: abiFabrique, functionName: "createAccount", args: [proprietaire.address, 0n] }),
        callData: encodeFunctionData({ abi: abiCompte, functionName: "execute", args: [vote, 0n, appel] }),
        ...LIMITES,
        preVerificationGas: R.preVerificationGas,
        maxFeePerGas: maxFee,
        maxPriorityFeePerGas: maxPourboire,
        paymaster,
        paymasterData: "0x",
        signature: "0x",
    };
    // Sur Sepolia, le coût de création du compte varie (EIP-8037) : on demande au bundler d'estimer les limites
    // de gas de CETTE opération, avec 30 % de marge. Si l'estimation échoue, on garde les limites fixes.
    if (NOM === "sepolia" || process.env.ESTIMER_GAS) {
        try {
            const hashEstim = getUserOperationHash({ userOperation: userOp, entryPointAddress: R.entryPoint, entryPointVersion: "0.7", chainId: R.chaine.id });
            userOp.signature = await proprietaire.signMessage({ message: { raw: hashEstim } });
            const est = await bundler("eth_estimateUserOperationGas", [formatUserOperationRequest(userOp), R.entryPoint]);
            const marge = (v) => (BigInt(v) * 13n) / 10n;
            userOp.verificationGasLimit = marge(est.verificationGasLimit);
            userOp.callGasLimit = marge(est.callGasLimit);
            userOp.preVerificationGas = marge(est.preVerificationGas);
            if (est.paymasterVerificationGasLimit) userOp.paymasterVerificationGasLimit = marge(est.paymasterVerificationGasLimit);
            // Sous les règles de Glamsterdam, Alto 0.0.21 sous-estime la création du compte (AA13) : planchers facultatifs.
            const plancher = (valeur, variable) => (valeur < BigInt(process.env[variable] ?? 0) ? BigInt(process.env[variable]) : valeur);
            userOp.verificationGasLimit = plancher(userOp.verificationGasLimit, "PLANCHER_VERIFICATION");
            userOp.callGasLimit = plancher(userOp.callGasLimit, "PLANCHER_APPEL");
        } catch (e) {
            console.log(`   (estimation impossible, limites fixes : ${e.details ?? e.shortMessage ?? e.message})`);
        }
    }
    const envoyer = async () => {
        const hash = getUserOperationHash({ userOperation: userOp, entryPointAddress: R.entryPoint, entryPointVersion: "0.7", chainId: R.chaine.id });
        userOp.signature = await proprietaire.signMessage({ message: { raw: hash } });
        return bundler("eth_sendUserOperation", [formatUserOperationRequest(userOp), R.entryPoint]);
    };
    const envoi = Date.now();
    let hashOp;
    try {
        hashOp = await envoyer();
    } catch (e) {
        const requis = minimumDemande(e.details ?? e.message);
        if (!requis) throw e;
        userOp.preVerificationGas = (requis * 12n) / 10n; // 2e essai avec le minimum demandé + 20 %
        hashOp = await envoyer();
    }
    // Attendre le reçu (d'abord une pause sur Sepolia : pas de bloc avant ~12 s).
    await pause(R.attente.premiere);
    for (let t = R.attente.premiere; t <= R.attente.maximum; t += R.attente.intervalle) {
        const recu = await bundler("eth_getUserOperationReceipt", [hashOp]);
        if (recu) {
            // Le RPC public peut ne pas encore connaître ce bloc (plusieurs serveurs) : réessayer quelques fois.
            const relire = async (lire) => {
                for (let essai = 1; ; essai++) {
                    try { return await lire(); } catch (e) { if (essai >= 10) throw e; await pause(2000); }
                }
            };
            const tx = await relire(() => lecteur.getTransactionReceipt({ hash: recu.receipt.transactionHash }));
            const bloc = await relire(() => lecteur.getBlock({ blockNumber: tx.blockNumber }));
            return {
                reussi: recu.success,
                transaction: tx.transactionHash,
                bloc: Number(tx.blockNumber),
                // gas de CETTE opération (le bundler peut regrouper plusieurs opérations dans une transaction)
                gas: Number(BigInt(recu.actualGasUsed)),
                gasTransaction: Number(tx.gasUsed), // gas de toute la transaction handleOps
                prixGas: Number(tx.effectiveGasPrice),
                coutWei: (BigInt(recu.actualGasCost)).toString(), // ce que le dépôt du paymaster a payé
                // heure du bloc − heure d'envoi, en secondes entières (l'heure d'un bloc est à la seconde près)
                latence: Number(bloc.timestamp) - Math.floor(envoi / 1000),
                envoyeur: tx.from,
            };
        }
        await pause(R.attente.intervalle);
    }
    throw new Error(`Aucun reçu après ${R.attente.maximum / 1000} s.`);
}

// envoyerAppel, avec de nouvelles tentatives si le bundler refuse temporairement (trop d'opérations en attente…).
async function envoyerAvecReprise(vote, paymaster, appel) {
    for (let essai = 1; ; essai++) {
        try {
            return await envoyerAppel(vote, paymaster, appel);
        } catch (e) {
            const msg = e.details ?? e.shortMessage ?? e.message;
            if (essai >= 8 || !refusTemporaire(msg)) throw e;
            console.log(`   refus temporaire (essai ${essai}) : ${String(msg).slice(0, 110)}`);
            await pause(3000 * essai);
        }
    }
}

// Ligne de progression : « [237/1000] … ».
const debutPhase = { t: 0 };
function progression(fait, total) {
    const ecoule = (Date.now() - debutPhase.t) / 1000;
    const reste = fait ? Math.round(((total - fait) * ecoule) / fait / 60) : "?";
    return `[${fait}/${total}] ~${reste} min restantes`;
}

function noter(mesure) {
    const toutes = existsSync(FICHIER_RESULTATS) ? JSON.parse(readFileSync(FICHIER_RESULTATS, "utf8")) : [];
    toutes.push({ reseau: NOM, date: new Date().toISOString(), ...mesure });
    writeFileSync(FICHIER_RESULTATS, JSON.stringify(toutes, null, 2));
}

async function paymasterDe(vote) {
    const organisateur = await lire(vote, "ORGANISATEUR");
    const p = trouverPaymaster(vote, organisateur, await lecteur.getTransactionCount({ address: organisateur }));
    if (!p) throw new Error("Paymaster introuvable (le vote n'a pas été créé par la page Organiser).");
    return p;
}

function resumer(type, mesures) {
    const ok = mesures.filter((m) => m.reussi);
    const st = (cle) => statistiques(ok.map((m) => m[cle]));
    const cout = ok.reduce((a, m) => a + BigInt(m.coutWei), 0n);
    console.log(`\n${type} : ${ok.length} réussies sur ${mesures.length}`);
    if (!ok.length) return;
    const g = st("gas"), l = st("latence");
    console.log(`  gas      moyenne ${Math.round(g.moyenne)}  (min ${g.min}, max ${g.max})`);
    console.log(`  latence  moyenne ${l.moyenne.toFixed(1)} s  (min ${l.min.toFixed(1)}, max ${l.max.toFixed(1)})`);
    if (ok[0].preuve !== undefined) {
        const p = st("preuve");
        console.log(`  preuve   moyenne ${p.moyenne.toFixed(2)} s  (min ${p.min.toFixed(2)}, max ${p.max.toFixed(2)})`);
    }
    console.log(`  coût payé par le dépôt : ${cout} wei`);
}

// ---------- Commandes ----------
// `autres` : adresses ajoutées à la liste affichée, sans clé (ex. Alice et Bob, qui votent à la main dans la page).
async function preparer(n, autres = []) {
    const cles = Array.from({ length: n }, () => generatePrivateKey());
    writeFileSync(FICHIER_VOTANTS, JSON.stringify({ reseau: NOM, cles }, null, 2));
    const adresses = [...autres.map((a) => getAddress(a)), ...cles.map((c) => privateKeyToAccount(c).address)];
    writeFileSync(FICHIER_ADRESSES, adresses.join("\n") + "\n");
    console.log(`${n} votants créés (${FICHIER_VOTANTS}, ignoré par git)${autres.length ? ` + ${autres.length} adresse(s) ajoutée(s)` : ""}.`);
    console.log(`Les ${adresses.length} adresses à coller dans la page Organiser sont dans ${FICHIER_ADRESSES}.`);
    if (adresses.length <= 20) console.log("\n" + adresses.join("\n"));
}

async function inscrire(vote) {
    const votants = lireVotants();
    const paymaster = await paymasterDe(vote);
    const liste = (await evenements(vote, "ListeVotants")).flatMap((e) => e.args.adresses.map((a) => getAddress(a)));
    const arbre = StandardMerkleTree.of(liste.map((a) => [a]), ["address"]);
    // Les votants du script doivent être dans la liste de CE vote (sinon : mauvaise adresse de vote, ou préparés pour un autre).
    const absents = votants.filter((v) => !liste.includes(v.address));
    if (absents.length === votants.length) {
        throw new Error(`Aucun votant de ${FICHIER_VOTANTS} n'est dans la liste du vote ${vote}. Mauvaise adresse de vote, ou votants préparés pour un autre vote ?`);
    }
    for (const v of absents) console.log(`${v.address} n'est pas dans la liste de ce vote : ignoré.`);
    const dejaInscrits = new Set((await evenements(vote, "Inscrit")).map((e) => getAddress(e.args.votant)));
    const aFaire = votants.map((v, i) => ({ v, i })).filter(({ v }) => liste.includes(v.address) && !dejaInscrits.has(v.address));
    console.log(`${votants.length - aFaire.length} déjà inscrits ou absents de la liste, ${aFaire.length} à inscrire (${PARALLELE} à la fois).`);
    const mesures = [];
    let fait = 0;
    debutPhase.t = Date.now();
    restantes.n = aFaire.length;
    await enParallele(aFaire, PARALLELE, async ({ v: votant, i }) => {
        if (disjoncteur.ouvert) return;
        try {
            const empreinte = (await identite(votant, vote)).commitment;
            const signature = await votant.signTypedData({
                domain: { name: "VoteAnonyme", version: "1", chainId: R.chaine.id, verifyingContract: vote },
                types: { Inscription: [{ name: "empreinte", type: "uint256" }] },
                primaryType: "Inscription",
                message: { empreinte },
            });
            const chemin = arbre.getProof([votant.address]);
            const appel = encodeFunctionData({ abi: abiVote, functionName: "inscrireParSignature", args: [votant.address, empreinte, chemin, signature] });
            const m = await envoyerAvecReprise(vote, paymaster, appel);
            noter({ type: "inscription", vote, votant: i + 1, ...m });
            mesures.push(m);
            fait++;
            disjoncteur.succes();
            restantes.n = Math.max(1, aFaire.length - fait);
            console.log(`${progression(fait, aFaire.length)}  votant ${i + 1} ${m.reussi ? "inscrit" : "REFUSÉ par le contrat (déjà inscrit ?), payé par le dépôt"}  gas ${m.gas}  latence ${m.latence.toFixed(1)} s`);
        } catch (e) {
            fait++;
            disjoncteur.echec();
            console.log(`${progression(fait, aFaire.length)}  votant ${i + 1} ÉCHEC : ${nommerErreur(e.details ?? e.shortMessage ?? e.message)}`);
            if (disjoncteur.ouvert) console.log("5 échecs d'affilée : arrêt (relancer la même commande après avoir réglé le problème).");
        }
    });
    resumer("Inscriptions", mesures);
}

async function voter(vote) {
    const votants = lireVotants();
    const paymaster = await paymasterDe(vote);
    const [groupe, nbOptions, debut] = await Promise.all([lire(vote, "GROUPE"), lire(vote, "nbOptions"), lire(vote, "DATE_DEBUT")]);
    // Décompte jusqu'à l'ouverture, sur une seule ligne réécrite chaque seconde (\r ramène au début de la ligne).
    while (Number(debut) * 1000 + 2000 > Date.now()) {
        const reste = Math.ceil((Number(debut) * 1000 + 2000 - Date.now()) / 1000);
        process.stdout.write(`\rLe vote ouvre dans ${Math.floor(reste / 60)} min ${String(reste % 60).padStart(2, "0")} s…   `);
        await pause(1000);
    }
    process.stdout.write("\rLe vote est ouvert.                          \n");
    const empreintes = (await evenements(vote, "Inscrit")).map((e) => e.args.empreinte);
    const groupeSemaphore = new Group(empreintes);
    const racine = await lecteur.readContract({ address: R.semaphore, abi: abiSemaphore, functionName: "getMerkleTreeRoot", args: [groupe] });
    if (groupeSemaphore.root !== racine) throw new Error("Le groupe reconstruit ne correspond pas à celui de Semaphore.");
    const nullifiersVus = new Set((await evenements(vote, "AVote")).map((e) => e.args.nullifier));
    const mesures = [];
    let fait = 0;
    debutPhase.t = Date.now();
    restantes.n = votants.length;
    await enParallele(votants.map((v, i) => ({ v, i })), PARALLELE, async ({ v: votant, i }) => {
        if (disjoncteur.ouvert) return;
        try {
            const id = await identite(votant, vote);
            if (groupeSemaphore.indexOf(id.commitment) < 0) { fait++; return; } // pas inscrit
            const option = BigInt(i) % nbOptions; // les options à tour de rôle
            const t0 = performance.now();
            const p = await generateProof(id, groupeSemaphore, option, groupe);
            const preuve = (performance.now() - t0) / 1000;
            if (nullifiersVus.has(BigInt(p.nullifier))) { fait++; return; } // a déjà voté (reprise)
            const args = [{ merkleTreeDepth: BigInt(p.merkleTreeDepth), merkleTreeRoot: BigInt(p.merkleTreeRoot), nullifier: BigInt(p.nullifier), message: BigInt(p.message), scope: BigInt(p.scope), points: p.points.map(BigInt) }];
            const m = await envoyerAvecReprise(vote, paymaster, encodeFunctionData({ abi: abiVote, functionName: "voter", args }));
            noter({ type: "vote", vote, votant: i + 1, option: Number(option), preuve, ...m });
            mesures.push({ ...m, preuve });
            fait++;
            disjoncteur.succes();
            restantes.n = Math.max(1, votants.length - fait);
            console.log(`${progression(fait, votants.length)}  votant ${i + 1} ${m.reussi ? `vote ${option}` : "REFUSÉ par le contrat, payé par le dépôt"}  preuve ${preuve.toFixed(2)} s  gas ${m.gas}  latence ${m.latence.toFixed(1)} s`);
        } catch (e) {
            fait++;
            disjoncteur.echec();
            console.log(`${progression(fait, votants.length)}  votant ${i + 1} ÉCHEC : ${nommerErreur(e.details ?? e.shortMessage ?? e.message)}`);
            if (disjoncteur.ouvert) console.log("5 échecs d'affilée : arrêt (relancer la même commande après avoir réglé le problème).");
        }
    });
    resumer("Votes", mesures);
    console.log(`\nRésultats du vote : ${(await lire(vote, "resultats")).join(" · ")}`);
}

const [commande, argument, ...autres] = process.argv.slice(2);
if (commande === "preparer") await preparer(Number(argument ?? 10), autres);
else if (commande === "inscrire") await inscrire(getAddress(argument));
else if (commande === "voter") await voter(getAddress(argument));
else console.log("Usage : RESEAU=anvil|sepolia node js/election-simulee.mjs preparer N | inscrire 0xVOTE | voter 0xVOTE");
process.exit(0);
