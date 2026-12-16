// Module « chaîne » : les contrats (ABI produites par forge build) et leur lecture.
import type { Abi, Address, Hex } from "viem";
import { BLOC_DEPART, SEMAPHORE } from "@/config";
import { lecteur } from "./client";
import artefactVote from "@out/VoteAnonyme.sol/VoteAnonyme.json";
import artefactSemaphore from "@out/Semaphore.sol/Semaphore.json";
import artefactPaymaster from "@out/VotePaymaster.sol/VotePaymaster.json";
import artefactFabrique from "@out/SimpleAccountFactory.sol/SimpleAccountFactory.json";
import artefactCompte from "@out/SimpleAccount.sol/SimpleAccount.json";

// Les ABI viennent d'un fichier JSON : TypeScript ne connaît pas leur contenu exact, d'où les conversions
// (et les types des valeurs lues, donnés à chaque appel de lireVote et evenementsVote).
// On ajoute les erreurs de Semaphore : un refus de Semaphore affiche son nom au lieu d'un code.
export const abiVote = [...artefactVote.abi, ...artefactSemaphore.abi.filter((x) => x.type === "error")] as unknown as Abi;
export const codeVote = artefactVote.bytecode.object as Hex;
export const abiSemaphore = artefactSemaphore.abi as unknown as Abi;
// Le paymaster du vote (ERC-4337) : déployé par l'organisateur, il paie les inscriptions et les votes.
export const abiPaymaster = artefactPaymaster.abi as unknown as Abi;
export const codePaymaster = artefactPaymaster.bytecode.object as Hex;
// Le compte de vote (SimpleAccount) et sa fabrique : pour préparer la UserOperation du vote.
export const abiFabrique = artefactFabrique.abi as unknown as Abi;
export const abiCompte = artefactCompte.abi as unknown as Abi;

// Un événement du vote, avec les arguments attendus (A) et la transaction qui l'a émis.
export interface Evenement<A> {
    args: A;
    transactionHash: Hex;
    blockNumber: bigint;
}

export function lireVote<T>(vote: Address, fonction: string, args: readonly unknown[] = []): Promise<T> {
    return lecteur.readContract({ address: vote, abi: abiVote, functionName: fonction, args }) as Promise<T>;
}

// Tous les événements `nom` du vote (ListeVotants, Inscrit, AVote), dans l'ordre de la chaîne.
export async function evenementsVote<A>(vote: Address, nom: string): Promise<Evenement<A>[]> {
    const journaux = await lecteur.getContractEvents({ address: vote, abi: abiVote, eventName: nom, fromBlock: BLOC_DEPART });
    return journaux as unknown as Evenement<A>[];
}

// Racine du groupe gardée par Semaphore (sert à vérifier le groupe reconstruit dans le navigateur).
export function racineGroupe(groupe: bigint): Promise<bigint> {
    return lecteur.readContract({ address: SEMAPHORE, abi: abiSemaphore, functionName: "getMerkleTreeRoot", args: [groupe] }) as Promise<bigint>;
}

// Y a-t-il un contrat à cette adresse, sur ce réseau ?
export async function contratExiste(adresse: Address): Promise<boolean> {
    const code = await lecteur.getCode({ address: adresse });
    return !!code && code !== "0x";
}
