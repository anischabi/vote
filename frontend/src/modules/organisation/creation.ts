// Module « organisation » : création d'un vote (racine des adresses, déploiement, publication de la liste).
import type { Address, Hex } from "viem";
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { COUT_MAX, ENTRYPOINT, FABRIQUE, SEMAPHORE } from "@/config";
import { attendreRecu, fraisGas } from "@/modules/chaine/client";
import { abiPaymaster, abiVote, codePaymaster, codeVote } from "@/modules/chaine/contrats";
import { portefeuille } from "@/modules/portefeuille/metamask";
import type { Formulaire } from "./validation";

// Une transaction ne peut pas tout contenir : la liste est publiée par paquets (~12 M gas chacun).
export const TAILLE_PAQUET = 10_000;

// Racine de la liste, format standard d'OpenZeppelin (le même que VoteAnonyme.feuille).
export function racineAdresses(adresses: Address[]): Hex {
    return StandardMerkleTree.of(
        adresses.map((a): [string] => [a]),
        ["address"]
    ).root as Hex;
}

// Les paquets de la liste, dans l'ordre.
export function paquets<T>(liste: T[], taille: number = TAILLE_PAQUET): T[][] {
    const resultat: T[][] = [];
    for (let i = 0; i < liste.length; i += taille) resultat.push(liste.slice(i, i + taille));
    return resultat;
}

// Chaque transaction propose au portefeuille le prix du gas du réseau (fraisGas), pour ne pas payer trop cher.
// Déploie VoteAnonyme, puis son paymaster (ERC-4337) avec le dépôt qui paiera les inscriptions et les votes,
// puis publie la liste. etape(texte) : pour afficher où on en est.
// Renvoie l'adresse du vote et celle de son paymaster (les deux vont dans le lien à partager).
export async function creerVote(
    { compte, titre, dateDebut, dateFin, options, adresses, depot }: Formulaire & { compte: Address },
    etape: (texte: string) => void = () => {}
): Promise<{ vote: Address; paymaster: Address }> {
    const organisateur = portefeuille(compte);

    etape("Confirmez le vote dans le portefeuille (1 sur 4)…");
    const hash = await organisateur.deployContract({
        abi: abiVote,
        bytecode: codeVote,
        args: [SEMAPHORE, titre, dateDebut, dateFin, options, racineAdresses(adresses)],
        ...(await fraisGas())
    });
    etape("Déploiement en cours…");
    const vote = (await attendreRecu(hash)).contractAddress;
    if (!vote) throw new Error("Le déploiement n'a pas créé de contrat.");

    // Le paymaster de ce vote : il paiera seulement inscrireParSignature() (avant le vote) et voter() (pendant)
    // de CE vote, depuis un compte neuf créé par la fabrique, pour au plus COUT_MAX par envoi.
    etape("Confirmez le paymaster dans le portefeuille (2 sur 4)…");
    const hashPaymaster = await organisateur.deployContract({
        abi: abiPaymaster,
        bytecode: codePaymaster,
        args: [ENTRYPOINT, vote, FABRIQUE, COUT_MAX],
        ...(await fraisGas())
    });
    etape("Déploiement du paymaster en cours…");
    const paymaster = (await attendreRecu(hashPaymaster)).contractAddress;
    if (!paymaster) throw new Error("Le déploiement du paymaster n'a pas créé de contrat.");

    // Le dépôt va dans l'EntryPoint, au nom du paymaster : c'est lui qui paiera les inscriptions et les votes.
    etape("Confirmez le dépôt dans le portefeuille (3 sur 4)…");
    const hashDepot = await organisateur.writeContract({ address: paymaster, abi: abiPaymaster, functionName: "deposit", value: depot, ...(await fraisGas()) });
    await attendreRecu(hashDepot);

    const liste = paquets(adresses);
    for (const [i, paquet] of liste.entries()) {
        etape(`Confirmez la liste dans le portefeuille (4 sur 4, paquet ${i + 1} sur ${liste.length})…`);
        const hashPaquet = await organisateur.writeContract({ address: vote, abi: abiVote, functionName: "publierAdresses", args: [paquet], ...(await fraisGas()) });
        await attendreRecu(hashPaquet);
    }
    return { vote, paymaster };
}
