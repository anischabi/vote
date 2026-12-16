// Module « inscription » : Alice échange son adresse contre une place anonyme dans le groupe.
// Cette étape n'est PAS anonyme : l'événement Inscrit montre son adresse et son empreinte.
// Elle est gratuite pour Alice : elle signe seulement (deux fenêtres « Signer », aucune transaction),
// et la page envoie l'inscription par ERC-4337, payée par le paymaster du vote.
import type { Address, Hex } from "viem";
import { RESEAU } from "@/config";
import { attendreRecu } from "@/modules/chaine/client";
import { portefeuille } from "@/modules/portefeuille/metamask";
import { signerIdentite } from "@/modules/anonymat/identite";
import { inscrireParErc4337, verifierPaymaster } from "@/modules/envoi/erc4337";
import type { EtatVote } from "@/modules/vote/types";

export async function inscrire(
    { etat, compte, paymaster }: { etat: EtatVote; compte: Address; paymaster: Address },
    etape: (texte: string) => void = () => {}
): Promise<Hex> {
    if (!etat.arbre) throw new Error("La liste des votants n'est pas encore publiée.");
    await verifierPaymaster(etat.vote, paymaster);

    // 1. L'identité secrète vient d'une signature du votant : rien n'est gardé dans le navigateur.
    // Au vote, la même signature redonnera la même identité.
    etape("Signez dans le portefeuille (1 sur 2) pour créer votre identité secrète…");
    const empreinte = (await signerIdentite(compte, etat.vote)).commitment;

    // 2. Le message d'inscription (EIP-712), mêmes champs que VoteAnonyme.sol : « j'inscris cette empreinte ».
    // Le domaine (nom, version, réseau, adresse du vote) fait que la signature ne vaut que pour ce vote.
    etape("Signez dans le portefeuille (2 sur 2) pour demander l'inscription…");
    const signature = await portefeuille(compte).signTypedData({
        domain: { name: "VoteAnonyme", version: "1", chainId: RESEAU.id, verifyingContract: etat.vote },
        types: { Inscription: [{ name: "empreinte", type: "uint256" }] },
        primaryType: "Inscription",
        message: { empreinte }
    });

    // 3. Preuve de Merkle que l'adresse fait partie des adresses autorisées (I2), puis envoi par ERC-4337.
    const chemin = etat.arbre.getProof([compte]) as Hex[];
    etape("Envoi de l'inscription…");
    const hash = await inscrireParErc4337(etat.vote, paymaster, { votant: compte, empreinte, chemin, signature });
    await attendreRecu(hash);
    return hash;
}
