// Module « chaîne » : tous les votes de la plateforme, et le paymaster de chacun, sans lien ni nouveau contrat.
//  - Les votes : chaque VoteAnonyme crée son groupe dans Semaphore, qui émet GroupAdminUpdated(groupe, 0x0, vote).
//    On lit ces événements, puis on garde seulement les admins qui sont bien un VoteAnonyme de ce Semaphore
//    (Semaphore contient aussi les groupes d'autres projets).
//  - Le paymaster : recalculé à partir de l'organisateur du vote (voir paymaster.ts), puis vérifié.
import { getAddress, parseAbiItem, zeroAddress, type Address } from "viem";
import { BLOC_DEPART, SEMAPHORE } from "@/config";
import { heureBlockchain, lecteur } from "./client";
import { lireVote } from "./contrats";
import { trouverPaymaster } from "./paymaster";
import { verifierPaymaster } from "@/modules/envoi/erc4337";
import { phaseDuVote } from "@/modules/vote/phase";
import type { Phase } from "@/modules/vote/types";

// Ce que la liste des votes affiche pour chacun.
export interface ResumeVote {
    vote: Address;
    titre: string;
    organisateur: Address;
    debut: bigint;
    fin: bigint;
    options: string[];
    resultats: readonly bigint[];
    phase: Phase;
}

const groupeCree = parseAbiItem(
    "event GroupAdminUpdated(uint256 indexed groupId, address indexed oldAdmin, address indexed newAdmin)"
);

// Tous les votes, du plus récent au plus ancien.
export async function listerVotes(): Promise<ResumeVote[]> {
    const journaux = await lecteur.getLogs({
        address: SEMAPHORE,
        event: groupeCree,
        args: { oldAdmin: zeroAddress }, // création d'un groupe (pas un changement d'admin)
        fromBlock: BLOC_DEPART
    });
    const maintenant = await heureBlockchain();
    const votes = await Promise.all(
        journaux.map((j) => resumer(getAddress(j.args.newAdmin!), j.args.groupId!, maintenant).catch(() => null))
    );
    return votes.filter((v): v is ResumeVote => v !== null).reverse();
}

// Résumé d'un vote, ou une erreur si `adresse` n'est pas un VoteAnonyme de ce Semaphore pour ce groupe.
async function resumer(adresse: Address, groupe: bigint, maintenant: bigint): Promise<ResumeVote> {
    const [semaphore, sonGroupe] = await Promise.all([lireVote<Address>(adresse, "SEMAPHORE"), lireVote<bigint>(adresse, "GROUPE")]);
    if (semaphore.toLowerCase() !== SEMAPHORE.toLowerCase() || sonGroupe !== groupe) throw new Error("Pas un de nos votes.");
    const [titre, organisateur, debut, fin, resultats, nbOptions] = await Promise.all([
        lireVote<string>(adresse, "TITRE"),
        lireVote<Address>(adresse, "ORGANISATEUR"),
        lireVote<bigint>(adresse, "DATE_DEBUT"),
        lireVote<bigint>(adresse, "DATE_FIN"),
        lireVote<readonly bigint[]>(adresse, "resultats"),
        lireVote<bigint>(adresse, "nbOptions")
    ]);
    const options = await Promise.all(Array.from({ length: Number(nbOptions) }, (_, i) => lireVote<string>(adresse, "options", [BigInt(i)])));
    return { vote: adresse, titre, organisateur, debut, fin, options, resultats, phase: phaseDuVote(maintenant, debut, fin) };
}

// Le paymaster du vote, retrouvé et vérifié (null si la page Organiser ne l'a pas déployé juste après le vote).
export async function retrouverPaymaster(vote: Address): Promise<Address | null> {
    const organisateur = await lireVote<Address>(vote, "ORGANISATEUR");
    const nbTransactions = await lecteur.getTransactionCount({ address: organisateur });
    const paymaster = trouverPaymaster(vote, organisateur, nbTransactions);
    if (!paymaster) return null;
    try {
        await verifierPaymaster(vote, paymaster);
        return paymaster;
    } catch {
        return null;
    }
}
