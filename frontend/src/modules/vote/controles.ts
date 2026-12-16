// Module « vote » : les contrôles que n'importe qui peut refaire à partir de la chaîne. Sans dépendance (testé par les tests Node).
import type { EtatVote } from "./types";

export interface Controle {
    etiquette: string; // affichée
    texte: string; // en infobulle : ce qui est vérifié
    ok: boolean;
}

type Donnees = Pick<EtatVote, "listeConforme" | "liste" | "inscrits" | "votes" | "resultats">;

export function controlesVote(e: Donnees): Controle[] {
    const total = e.resultats.reduce((a, b) => a + b, 0n);
    const nullifiers = new Set(e.votes.map((v) => v.nullifier));
    const autorisees = new Set(e.liste.map((a) => a.toLowerCase()));
    return [
        { etiquette: "Liste conforme", texte: "La liste publiée redonne la racine de Merkle des adresses autorisées du contrat", ok: e.listeConforme },
        { etiquette: "Inscrits autorisés", texte: "Chaque inscription vient d'une adresse autorisée", ok: e.inscrits.every((i) => autorisees.has(i.votant.toLowerCase())) },
        { etiquette: "Aucun double vote", texte: "Chaque vote a un nullifier différent (personne n'a voté deux fois)", ok: nullifiers.size === e.votes.length },
        { etiquette: "Votes ≤ inscrits", texte: "Pas plus de votes que d'inscrits", ok: e.votes.length <= e.inscrits.length },
        { etiquette: "Total exact", texte: "Le total des résultats égale le nombre de votes publiés", ok: total === BigInt(e.votes.length) }
    ];
}
