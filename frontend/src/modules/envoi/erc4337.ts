// Module « envoi » : l'inscription et le vote envoyés par ERC-4337, payés par le paymaster du vote.
// Le navigateur crée une clé privée neuve (jamais enregistrée), prépare la UserOperation, la signe
// et l'envoie au bundler. Le bundler envoie ensuite handleOps depuis son propre compte, EntryPoint crée
// un compte neuf, le paymaster accepte de payer, et ce compte appelle voter() ou inscrireParSignature().
// Chaque envoi a sa propre clé, donc son propre compte : le compte de l'inscription n'est jamais celui du vote.
// Au vote, aucune adresse du votant n'apparaît : ni pour envoyer, ni pour payer.
// Même logique que backend/js/erc4337.mjs (testé contre Alto par backend/js/erc4337.test.mjs).
import { createClient, decodeErrorResult, encodeFunctionData, http, parseAbi, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { formatUserOperationRequest, getUserOperationHash, type UserOperation } from "viem/account-abstraction";
import { ATTENTE_RECU, BUNDLER, COUT_MAX, ENTRYPOINT, ESTIMER_GAS, FABRIQUE, PRE_VERIFICATION_GAS, RESEAU } from "@/config";
import { lecteur } from "@/modules/chaine/client";
import { abiCompte, abiFabrique, abiVote } from "@/modules/chaine/contrats";
import { argsVoter, type Preuve } from "./args";

// Les méthodes du bundler (eth_sendUserOperation, pimlico_…) ne sont pas dans les types de viem, d'où la conversion.
const bundler = createClient({ transport: http(BUNDLER) });
const rpcBundler = bundler.request as (args: { method: string; params?: unknown[] }) => Promise<unknown>;

// Limites de gas fixes, comme dans les tests du backend. Une estimation par Alto dépasserait COUT_MAX,
// car Alto simule avec des limites de plusieurs millions de gas. Un 1er vote utilise environ 600 000 gas.
const LIMITES = {
    verificationGasLimit: 500_000n,
    callGasLimit: 600_000n,
    preVerificationGas: PRE_VERIFICATION_GAS, // 100 000 sur anvil, 500 000 sur Sepolia (EIP-8037)
    paymasterVerificationGasLimit: 100_000n,
    paymasterPostOpGasLimit: 0n
};

// Le paymaster du lien appartient-il bien à ce vote ? (un lien modifié pointerait vers un autre paymaster)
export async function verifierPaymaster(vote: Address, paymaster: Address): Promise<void> {
    const sonVote = await lecteur.readContract({
        address: paymaster,
        abi: parseAbi(["function VOTE() view returns (address)"]),
        functionName: "VOTE"
    }).catch(() => null);
    if (sonVote?.toLowerCase() !== vote.toLowerCase()) {
        throw new Error(`Le paymaster du lien (${paymaster}) n'appartient pas à ce vote. Le lien est modifié ou incomplet.`);
    }
}

// Envoie le vote et renvoie le hash de la transaction handleOps (la page vérifie ensuite son reçu).
export function envoyerParErc4337(vote: Address, paymaster: Address, preuve: Preuve): Promise<Hex> {
    return envoyerAppel(vote, paymaster, encodeFunctionData({ abi: abiVote, functionName: "voter", args: argsVoter(preuve) }));
}

// Inscription gratuite : envoie inscrireParSignature(votant, empreinte, chemin, signature), payée par le paymaster.
export function inscrireParErc4337(
    vote: Address,
    paymaster: Address,
    args: { votant: Address; empreinte: bigint; chemin: Hex[]; signature: Hex }
): Promise<Hex> {
    return envoyerAppel(
        vote,
        paymaster,
        encodeFunctionData({
            abi: abiVote,
            functionName: "inscrireParSignature",
            args: [args.votant, args.empreinte, args.chemin, args.signature]
        })
    );
}

// Fait faire `appel` au contrat du vote par un compte neuf, payé par le paymaster. Renvoie le hash de handleOps.
async function envoyerAppel(vote: Address, paymaster: Address, appel: Hex): Promise<Hex> {
    // La clé privée neuve, et l'adresse du compte qu'elle possédera (calculée d'avance par la fabrique).
    const proprietaire = privateKeyToAccount(generatePrivateKey());
    const compteVote = (await lecteur.readContract({
        address: FABRIQUE,
        abi: abiFabrique,
        functionName: "getAddress",
        args: [proprietaire.address, 0n]
    })) as Address;

    // Prix du gas demandé par Alto. Le paymaster refuse si les frais max dépassent COUT_MAX.
    const prix = (await rpcBundler({ method: "pimlico_getUserOperationGasPrice" })) as {
        standard: { maxFeePerGas: Hex; maxPriorityFeePerGas: Hex };
    };
    const maxFeePerGas = BigInt(prix.standard.maxFeePerGas);

    const userOp: UserOperation<"0.7"> = {
        sender: compteVote,
        nonce: 0n,
        // factory + factoryData = initCode : le compte de vote est créé par ce même vote.
        factory: FABRIQUE,
        factoryData: encodeFunctionData({ abi: abiFabrique, functionName: "createAccount", args: [proprietaire.address, 0n] }),
        // Le compte neuf fait l'appel demandé (voter ou inscrireParSignature) sur le contrat du vote.
        callData: encodeFunctionData({ abi: abiCompte, functionName: "execute", args: [vote, 0n, appel] }),
        ...LIMITES,
        maxFeePerGas,
        maxPriorityFeePerGas: BigInt(prix.standard.maxPriorityFeePerGas),
        paymaster,
        paymasterData: "0x",
        signature: "0x"
    };

    const signer = async (): Promise<void> => {
        const hash = getUserOperationHash({ userOperation: userOp, entryPointAddress: ENTRYPOINT, entryPointVersion: "0.7", chainId: RESEAU.id });
        userOp.signature = await proprietaire.signMessage({ message: { raw: hash } });
    };

    // Sur Sepolia : le bundler estime les limites de gas de CETTE opération, avec 30 % de marge (voir reseaux.ts).
    // Si l'estimation échoue, on garde les limites fixes.
    if (ESTIMER_GAS) {
        try {
            await signer();
            const est = (await rpcBundler({ method: "eth_estimateUserOperationGas", params: [formatUserOperationRequest(userOp), ENTRYPOINT] })) as {
                verificationGasLimit: Hex;
                callGasLimit: Hex;
                preVerificationGas: Hex;
                paymasterVerificationGasLimit?: Hex;
            };
            const marge = (v: Hex): bigint => (BigInt(v) * 13n) / 10n;
            userOp.verificationGasLimit = marge(est.verificationGasLimit);
            userOp.callGasLimit = marge(est.callGasLimit);
            userOp.preVerificationGas = marge(est.preVerificationGas);
            if (est.paymasterVerificationGasLimit) userOp.paymasterVerificationGasLimit = marge(est.paymasterVerificationGasLimit);
        } catch (e) {
            console.warn("Estimation du gas impossible, limites fixes :", e);
        }
    }

    // Le paymaster refuse si les frais max (limites de gas × prix max) dépassent COUT_MAX.
    const fraisMax =
        (userOp.verificationGasLimit + userOp.callGasLimit + userOp.preVerificationGas + (userOp.paymasterVerificationGasLimit ?? 0n)) *
        maxFeePerGas;
    if (fraisMax > COUT_MAX) throw new Error("Le prix du gas est trop élevé en ce moment. Le paymaster refuserait de payer.");

    // Signature par la clé privée de vote (le même hash que EntryPoint.getUserOpHash), puis envoi.
    // Sur Sepolia, le minimum de preVerificationGas (EIP-8037) varie d'une opération à l'autre : si le bundler
    // le refuse en donnant le minimum (« required: N »), on renvoie une fois avec N + 20 %.
    const envoyer = async (): Promise<Hex> => {
        await signer();
        return (await rpcBundler({ method: "eth_sendUserOperation", params: [formatUserOperationRequest(userOp), ENTRYPOINT] })) as Hex;
    };
    let hashRecu: Hex;
    try {
        hashRecu = await envoyer();
    } catch (e) {
        const requis = /preVerificationGas[^]*?required: (\d+)/.exec(String((e as { details?: string }).details ?? (e as Error).message));
        if (!requis) throw e;
        userOp.preVerificationGas = (BigInt(requis[1]!) * 12n) / 10n;
        hashRecu = await envoyer();
    }

    // Le reçu de la UserOperation : le bundler l'a mise dans une transaction handleOps.
    // On attend d'abord (pas de bloc avant ~12 s sur Sepolia), puis on demande à intervalle (voir reseaux.ts).
    const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
    await pause(ATTENTE_RECU.premiere);
    for (let attendu = ATTENTE_RECU.premiere; attendu <= ATTENTE_RECU.maximum; attendu += ATTENTE_RECU.intervalle) {
        const recu = (await rpcBundler({ method: "eth_getUserOperationReceipt", params: [hashRecu] })) as {
            success: boolean;
            reason?: Hex;
            receipt: { transactionHash: Hex };
        } | null;
        if (recu) {
            // success = false : handleOps est passée (le dépôt a payé), mais le contrat du vote a refusé l'appel.
            if (!recu.success) throw new Error(`Refusé par le contrat (${nomErreur(recu.reason)}).`);
            return recu.receipt.transactionHash;
        }
        await pause(ATTENTE_RECU.intervalle);
    }
    throw new Error(`Le bundler n'a rien envoyé après ${ATTENTE_RECU.maximum / 1000} secondes.`);
}

// Nom de l'erreur du contrat (ex. Semaphore__YouAreUsingTheSameNullifierTwice), à partir des octets renvoyés.
function nomErreur(raison: Hex | undefined): string {
    if (!raison || raison === "0x") return "raison inconnue";
    try {
        return decodeErrorResult({ abi: abiVote, data: raison }).errorName;
    } catch {
        return raison;
    }
}
