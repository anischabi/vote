// Module « vote » : les types partagés par les autres modules (inscription, anonymat, envoi).
import type { Address, Hex } from "viem";
import type { StandardMerkleTree } from "@openzeppelin/merkle-tree";

//   inscription : avant DATE_DEBUT · vote : DATE_DEBUT <= maintenant < DATE_FIN · ferme : à partir de DATE_FIN
export type Phase = "inscription" | "vote" | "ferme";

// Une inscription (événement Inscrit) : l'adresse et l'empreinte publique ajoutée au groupe.
export interface Inscrit {
    votant: Address;
    empreinte: bigint;
    transaction: Hex;
}

// Un vote (événement AVote) : l'option et le nullifier, aucune adresse ni empreinte.
export interface VoteEmis {
    option: bigint;
    nullifier: bigint;
    transaction: Hex;
}

// Tout ce que la chaîne dit d'un vote, à un moment donné.
export interface EtatVote {
    vote: Address;
    titre: string;
    // Heure de création (bloc de la publication de la liste) : début de l'inscription sur la ligne du temps.
    creation: bigint;
    debut: bigint;
    fin: bigint;
    groupe: bigint;
    racine: Hex;
    resultats: readonly bigint[];
    options: string[];
    // La liste publiée (tous les paquets), et son arbre (null si rien n'est encore publié).
    liste: Address[];
    arbre: StandardMerkleTree<[string]> | null;
    listeConforme: boolean;
    // Dans l'ordre : c'est l'ordre des feuilles du groupe Semaphore.
    inscrits: Inscrit[];
    // Les votes, dans l'ordre. Les nullifiers déjà utilisés : une identité dont le nullifier est là a déjà voté.
    votes: VoteEmis[];
    nullifiersVus: Set<bigint>;
    maintenant: bigint;
    phase: Phase;
}
