// Module « vote » : la phase du vote, selon l'heure de la blockchain. Sans dépendance (testé par les tests Node).
// Début inclus, fin exclue, comme le contrat.
import type { Phase } from "./types";

export function phaseDuVote(maintenant: bigint, debut: bigint, fin: bigint): Phase {
    if (maintenant < debut) return "inscription";
    if (maintenant < fin) return "vote";
    return "ferme";
}
