// Module « vote » : la ligne du temps à l'échelle. Sans dépendance (testé par les tests Node).
//   Inscription : de la création du vote jusqu'au début du vote.
//   Vote : du début à la fin.
//   Clôture : un segment fixe à la fin (elle n'a pas de fin).
// Les largeurs sont en % de la ligne. Chaque segment garde un minimum, pour que son nom reste lisible.

const CLOTURE = 15; // %
const MINIMUM = 15; // %

export interface Frise {
    largeurs: [number, number, number];
    repere: number; // position de « maintenant », en %
}

export function proportionsFrise(creation: bigint, debut: bigint, fin: bigint, maintenant: bigint): Frise {
    const dureeInscription = Math.max(1, Number(debut - creation));
    const dureeVote = Math.max(1, Number(fin - debut));
    const reste = 100 - CLOTURE;
    let inscription = (reste * dureeInscription) / (dureeInscription + dureeVote);
    inscription = Math.min(reste - MINIMUM, Math.max(MINIMUM, inscription));
    const vote = reste - inscription;

    // Dans quel segment est « maintenant », et à quelle fraction de ce segment.
    const fraction = (depuis: bigint, duree: number): number => Math.min(1, Math.max(0, Number(maintenant - depuis) / duree));
    let repere: number;
    if (maintenant < debut) repere = inscription * fraction(creation, dureeInscription);
    else if (maintenant < fin) repere = inscription + vote * fraction(debut, dureeVote);
    else repere = reste + CLOTURE / 2;
    return { largeurs: [inscription, vote, CLOTURE], repere };
}
