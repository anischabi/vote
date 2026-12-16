// Module « portefeuille » : le compte du portefeuille connecté, partagé par toutes les pages.
// Un seul état pour toute l'application : l'en-tête et les pages voient le même compte.
import { readonly, ref } from "vue";
import type { Address } from "viem";
import { lecteur } from "@/modules/chaine/client";
import { compteDejaConnecte, connecter, quandCompteChange } from "./metamask";

const compte = ref<Address | null>(null);
const solde = ref<bigint | null>(null);
let installe = false;

async function changer(adresse: Address | null): Promise<void> {
    compte.value = adresse;
    solde.value = null;
    if (adresse) solde.value = await lecteur.getBalance({ address: adresse }).catch(() => null);
}

export function useCompte() {
    if (!installe) {
        installe = true;
        quandCompteChange(changer);
        compteDejaConnecte()
            .then(changer)
            .catch(() => {});
    }
    return {
        compte: readonly(compte),
        solde: readonly(solde),
        connecter: async () => changer(await connecter()),
        rafraichirSolde: () => changer(compte.value)
    };
}
