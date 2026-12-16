// Module « envoi » : on ne croit personne sur parole (ni le bundler) : on vérifie le reçu sur la chaîne.
import { parseEventLogs, type Address, type Hex, type TransactionReceipt } from "viem";
import { lecteur } from "@/modules/chaine/client";
import { abiVote } from "@/modules/chaine/contrats";
import { court } from "@/commun/format";

// Le bon vote : un événement AVote de CE contrat avec NOTRE nullifier (pas le vote de quelqu'un d'autre).
export async function verifierVote({ vote, hash, nullifier }: { vote: Address; hash: Hex; nullifier: bigint | string }): Promise<TransactionReceipt> {
    const recu = await lecteur.waitForTransactionReceipt({ hash });
    const votes = parseEventLogs({ abi: abiVote, logs: recu.logs, eventName: "AVote" });
    const leMien = votes.some(
        (v) => v.address.toLowerCase() === vote.toLowerCase() && (v.args as { nullifier?: bigint }).nullifier === BigInt(nullifier)
    );
    if (!leMien) throw new Error(`La transaction ${court(hash)} n'a pas enregistré le vote.`);
    return recu;
}
