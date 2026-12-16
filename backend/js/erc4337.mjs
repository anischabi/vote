// Envoi d'un vote par ERC-4337 avec le vrai bundler (Alto), partagé par :
//   js/erc4337-vote.mjs   (lancé à la main, affiche le résultat)
//   js/erc4337.test.mjs   (tests automatiques, node --test)
// Le code joue le rôle du navigateur d'Alice (étape 8) : clé privée de vote, UserOperation signée, envoi à Alto.
// Alto envoie ensuite handleOps sur anvil depuis son propre compte (étapes 9 à 16).

import { readFileSync } from "node:fs";
import { createPublicClient, createTestClient, createClient, http, encodeFunctionData } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import { getUserOperationHash, formatUserOperationRequest } from "viem/account-abstraction";

// ---------- Connexions ----------
const ANVIL = process.env.RPC_URL ?? "http://127.0.0.1:8545";
const ALTO = process.env.BUNDLER_URL ?? "http://127.0.0.1:3000";
export const chaine = createPublicClient({ chain: foundry, transport: http(ANVIL) });
const horloge = createTestClient({ chain: foundry, mode: "anvil", transport: http(ANVIL) });
const bundler = createClient({ transport: http(ALTO) }); // pour les méthodes eth_*UserOperation d'Alto

// ---------- Adresses (écrites par script/PreparerERC4337.s.sol) et ABI (produites par forge build) ----------
export const adresses = JSON.parse(readFileSync("erc4337-local.json", "utf8"));
const abi = (fichier) => JSON.parse(readFileSync(fichier, "utf8")).abi;
export const abiVote = abi("out/VoteAnonyme.sol/VoteAnonyme.json");
const abiFabrique = abi("out/SimpleAccountFactory.sol/SimpleAccountFactory.json");
const abiCompte = abi("out/SimpleAccount.sol/SimpleAccount.json");
const abiEntryPoint = abi("out/EntryPoint.sol/EntryPoint.json");

// Le compte 9 d'anvil : celui qu'Alto utilise pour envoyer handleOps (le bundler 0xB0B0 des figures).
export const COMPTE_ALTO = "0xa0Ee7A142d267C1f36714E4a8F75612F20a79720";

// Lit une preuve ZK faite d'avance par js/preuves-vote.mjs (groupe n° 0). cle = "aliceOui", "daveNonInscrit", etc.
function lirePreuve(cle) {
    const p = JSON.parse(readFileSync("test/donnees/preuves-vote.json", "utf8"))[cle];
    if (!p) throw new Error(`Preuve « ${cle} » absente de test/donnees/preuves-vote.json`);
    return {
        merkleTreeDepth: BigInt(p.merkleTreeDepth),
        merkleTreeRoot: BigInt(p.merkleTreeRoot),
        nullifier: BigInt(p.nullifier),
        message: BigInt(p.message),
        scope: BigInt(p.scope),
        points: p.points.map(BigInt),
    };
}

export async function lireResultats() {
    return chaine.readContract({ address: adresses.vote, abi: abiVote, functionName: "resultats" });
}

export async function lireDepot() {
    return chaine.readContract({
        address: adresses.entryPoint,
        abi: abiEntryPoint,
        functionName: "balanceOf",
        args: [adresses.paymaster],
    });
}

// Ouvre le vote : attend l'heure réelle, puis avance l'horloge d'anvil jusqu'à DATE_DEBUT.
// Alto compare les dates du paymaster (validAfter) à l'heure RÉELLE de l'ordinateur, pas à celle d'anvil.
// Sur un vrai réseau, les deux sont presque égales. Ici, il faut donc attendre que l'heure réelle atteigne DATE_DEBUT.
export async function ouvrirVote(afficher = console.log) {
    const debut = await chaine.readContract({ address: adresses.vote, abi: abiVote, functionName: "DATE_DEBUT" });
    const attente = Number(debut) - Math.floor(Date.now() / 1000);
    if (attente > 0) {
        afficher(`Le vote ouvre dans ${attente} s (heure réelle) : attente...`);
        await new Promise((r) => setTimeout(r, (attente + 1) * 1000));
    }
    const bloc = await chaine.getBlock();
    if (bloc.timestamp < debut) {
        await horloge.setNextBlockTimestamp({ timestamp: debut });
        await horloge.mine({ blocks: 1 });
        afficher(`Horloge d'anvil avancée jusqu'au début du vote (${debut}).`);
    }
}

// Envoie un vote par ERC-4337, avec une nouvelle clé privée de vote, donc un nouveau compte de vote.
// Renvoie le reçu d'Alto, la transaction handleOps et l'état avant et après.
export async function envoyerVote(cle, afficher = console.log) {
    // La clé privée de vote et l'adresse du compte de vote, calculée d'avance par la fabrique.
    const proprietaire = privateKeyToAccount(generatePrivateKey());
    const compteVote = await chaine.readContract({
        address: adresses.fabrique,
        abi: abiFabrique,
        functionName: "getAddress",
        args: [proprietaire.address, 0n],
    });
    afficher(`Clé privée de vote créée : owner ${proprietaire.address}`);
    afficher(`Compte de vote (pas encore créé) : ${compteVote}`);

    // La UserOperation (format 0.7 d'Alto : factory et factoryData forment l'initCode).
    // Prix du gas : celui que demande Alto.
    const prix = await bundler.request({ method: "pimlico_getUserOperationGasPrice", params: [] });
    const userOp = {
        sender: compteVote,
        nonce: 0n,
        factory: adresses.fabrique,
        factoryData: encodeFunctionData({
            abi: abiFabrique,
            functionName: "createAccount",
            args: [proprietaire.address, 0n],
        }),
        callData: encodeFunctionData({
            abi: abiCompte,
            functionName: "execute",
            args: [adresses.vote, 0n, encodeFunctionData({ abi: abiVote, functionName: "voter", args: [lirePreuve(cle)] })],
        }),
        // Limites de gas fixées comme dans les tests (une estimation par Alto dépasserait COUT_MAX,
        // car Alto simule avec des limites de plusieurs millions de gas).
        verificationGasLimit: 500_000n,
        callGasLimit: 600_000n,
        preVerificationGas: 100_000n,
        maxFeePerGas: BigInt(prix.standard.maxFeePerGas),
        maxPriorityFeePerGas: BigInt(prix.standard.maxPriorityFeePerGas),
        paymaster: adresses.paymaster,
        paymasterVerificationGasLimit: 100_000n,
        paymasterPostOpGasLimit: 0n,
        paymasterData: "0x",
        signature: "0x",
    };
    const maxCost =
        (userOp.verificationGasLimit +
            userOp.callGasLimit +
            userOp.preVerificationGas +
            userOp.paymasterVerificationGasLimit) *
        userOp.maxFeePerGas;

    // Signer avec la clé privée de vote (même hash que EntryPoint.getUserOpHash).
    const userOpHash = getUserOperationHash({
        userOperation: userOp,
        entryPointAddress: adresses.entryPoint,
        entryPointVersion: "0.7",
        chainId: foundry.id,
    });
    userOp.signature = await proprietaire.signMessage({ message: { raw: userOpHash } });

    // Envoyer à Alto (étape 8), puis attendre le reçu.
    const depotAvant = await lireDepot();
    const hashRecu = await bundler.request({
        method: "eth_sendUserOperation",
        params: [formatUserOperationRequest(userOp), adresses.entryPoint],
    });
    afficher(`UserOperation acceptée par Alto : ${hashRecu}`);

    let recu = null;
    for (let i = 0; i < 60 && !recu; i++) {
        recu = await bundler.request({ method: "eth_getUserOperationReceipt", params: [hashRecu] });
        if (!recu) await new Promise((r) => setTimeout(r, 500));
    }
    if (!recu) throw new Error("Aucun reçu après 30 secondes : regarder alto.log.");

    const tx = await chaine.getTransactionReceipt({ hash: recu.receipt.transactionHash });
    const code = await chaine.getCode({ address: compteVote });
    return {
        compteVote,
        maxCost,
        recu,
        tx,
        compteCree: Boolean(code && code !== "0x"),
        depotAvant,
        depotApres: await lireDepot(),
        resultats: await lireResultats(),
    };
}
