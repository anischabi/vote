// Module « chaîne » : lire la blockchain directement (gratuit, sans MetaMask).
import { createPublicClient, http, type Chain, type Hex, type HttpTransport, type PublicClient, type TransactionReceipt } from "viem";
import { RESEAU, RPC } from "@/config";

export const lecteur: PublicClient<HttpTransport, Chain> = createPublicClient({ chain: RESEAU, transport: http(RPC) });

// Attend le reçu d'une transaction envoyée par MetaMask. Si elle tarde, vérifie qu'elle n'est pas bloquée :
// après un redémarrage d'anvil (chaîne neuve), MetaMask se souvient des numéros de transaction (nonces)
// de l'ancienne chaîne et envoie un nonce trop grand. anvil met alors la transaction de côté pour toujours.
//  - sur anvil : la page règle elle-même le problème. Elle met le compte au nonce choisi par MetaMask
//    (anvil_setNonce), puis renvoie la même transaction signée. Son hash ne change pas : l'attente continue.
//  - sur un vrai réseau (ce cas n'y arrive pas) : on arrête d'attendre et on dit quoi faire.
export async function attendreRecu(hash: Hex): Promise<TransactionReceipt> {
    for (;;) {
        try {
            return await lecteur.waitForTransactionReceipt({ hash, timeout: 4_000 });
        } catch (e) {
            if ((e as Error).name !== "WaitForTransactionReceiptTimeoutError") throw e;
        }
        const tx = await lecteur.getTransaction({ hash });
        const attendu = await lecteur.getTransactionCount({ address: tx.from });
        if (tx.nonce <= attendu) continue; // en attente normale : on attend encore
        if (RESEAU.id === 31337) {
            await realignerSurAnvil(hash, tx.from, tx.nonce, attendu);
            continue;
        }
        throw new Error(
            `Transaction bloquée. MetaMask a utilisé le numéro de transaction (nonce) ${tx.nonce}, alors que la chaîne attend le ${attendu}.\n` +
                `Dans MetaMask, Settings → Developer tools (ou Advanced) → « Clear activity and nonce data », puis recharger la page et recommencer.`
        );
    }
}

// Anvil seulement (méthodes anvil_*) : le compte passe au nonce de la transaction, qui est renvoyée telle quelle.
async function realignerSurAnvil(hash: Hex, compte: Hex, nonce: number, attendu: number): Promise<void> {
    console.info(`[anvil] nonce de MetaMask ${nonce}, chaîne ${attendu} : compte ${compte} mis au nonce ${nonce}, transaction renvoyée.`);
    // Les méthodes anvil_* ne sont pas dans les types de viem, d'où la conversion.
    const rpc = lecteur.request as (args: { method: string; params: unknown[] }) => Promise<unknown>;
    const brute = (await rpc({ method: "eth_getRawTransactionByHash", params: [hash] })) as Hex;
    await rpc({ method: "anvil_setNonce", params: [compte, `0x${nonce.toString(16)}`] });
    await rpc({ method: "anvil_dropTransaction", params: [hash] });
    await rpc({ method: "eth_sendRawTransaction", params: [brute] });
}

// Heure de la blockchain, en secondes. Le prochain bloc aura au moins l'heure actuelle :
// sur anvil (un bloc seulement quand il y a une transaction), le dernier bloc peut dater de longtemps,
// et après evm_increaseTime il est en avance sur l'horloge : on prend le plus grand des deux.
export async function heureBlockchain(): Promise<bigint> {
    const dernierBloc = (await lecteur.getBlock()).timestamp;
    const maintenant = BigInt(Math.floor(Date.now() / 1000));
    return dernierBloc > maintenant ? dernierBloc : maintenant;
}

// Prix du gas à proposer au portefeuille pour une transaction, calculé à partir du réseau.
// Sans lui, MetaMask choisit son propre pourboire : sur Sepolia, environ 10 gwei au lieu de quelques wei,
// ce qui a coûté ~0,037 ETH pour deux déploiements (2026-11-30). Marge ×3 sur le prix de base, s'il monte un peu.
// Pourboire d'au moins 0,001 gwei : le réseau propose parfois 2 wei, trop peu pour être sûr d'être inclus vite.
// (0,001 gwei × ~2 M gas = 0,000002 ETH : négligeable.)
const POURBOIRE_MIN = 1_000_000n; // wei
export async function fraisGas(): Promise<{ maxFeePerGas: bigint; maxPriorityFeePerGas: bigint }> {
    const { maxFeePerGas, maxPriorityFeePerGas } = await lecteur.estimateFeesPerGas();
    const pourboire = maxPriorityFeePerGas > POURBOIRE_MIN ? maxPriorityFeePerGas : POURBOIRE_MIN;
    return { maxFeePerGas: maxFeePerGas * 3n + pourboire, maxPriorityFeePerGas: pourboire };
}
