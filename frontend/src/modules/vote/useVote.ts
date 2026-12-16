// Module « vote » : l'état d'un vote pour Vue (chargement, erreur, rechargement).
import { ref, shallowRef } from "vue";
import type { Address } from "viem";
import { texteErreur } from "@/commun/erreurs";
import { chargerEtat } from "./etat";
import type { EtatVote } from "./types";

export function useVote(vote: Address) {
    // shallowRef : l'état est remplacé d'un bloc à chaque chargement (il contient des bigint, un Set, un arbre).
    const etat = shallowRef<EtatVote | null>(null);
    const erreur = ref("");

    async function charger(): Promise<void> {
        try {
            etat.value = await chargerEtat(vote);
            erreur.value = "";
        } catch (e) {
            erreur.value = texteErreur(e);
        }
    }
    return { etat, erreur, charger };
}
