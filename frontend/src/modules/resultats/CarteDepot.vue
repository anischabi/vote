<!-- Le dépôt du paymaster, visible seulement par l'organisateur du vote.
     Pendant le vote : le montant restant. Une fois le vote fermé : un bouton pour le récupérer (withdrawTo du paymaster,
     déjà dans le contrat). Jamais avant la fermeture, pour ne pas priver les votants. -->
<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { formatEther, type Address } from "viem";
import { texteErreur } from "@/commun/erreurs";
import { attendreRecu, fraisGas, lecteur } from "@/modules/chaine/client";
import { abiPaymaster, lireVote } from "@/modules/chaine/contrats";
import { retrouverPaymaster } from "@/modules/chaine/votes";
import { choisirReseau, portefeuille } from "@/modules/portefeuille/metamask";
import { useCompte } from "@/modules/portefeuille/useCompte";
import type { EtatVote } from "@/modules/vote/types";

const props = defineProps<{ etat: EtatVote }>();
const { compte, rafraichirSolde } = useCompte();

const organisateur = ref<Address | null>(null);
const paymaster = ref<Address | null>(null);
const depot = ref<bigint | null>(null);
const enCours = ref(false);
const message = ref("");

async function lireDepot(): Promise<void> {
    if (!paymaster.value) return;
    depot.value = (await lecteur.readContract({ address: paymaster.value, abi: abiPaymaster, functionName: "getDeposit" })) as bigint;
}

onMounted(async () => {
    organisateur.value = await lireVote<Address>(props.etat.vote, "ORGANISATEUR");
    paymaster.value = await retrouverPaymaster(props.etat.vote).catch(() => null);
    await lireDepot();
});
watch(() => props.etat, lireDepot);

async function recuperer(): Promise<void> {
    if (!compte.value || !paymaster.value || !depot.value) return;
    enCours.value = true;
    message.value = "Confirmez dans le portefeuille…";
    try {
        await choisirReseau();
        const hash = await portefeuille(compte.value).writeContract({
            address: paymaster.value,
            abi: abiPaymaster,
            functionName: "withdrawTo",
            args: [compte.value, depot.value],
            ...(await fraisGas())
        });
        message.value = "Retrait en cours…";
        await attendreRecu(hash);
        await lireDepot();
        await rafraichirSolde();
        message.value = "✅ Dépôt récupéré.";
    } catch (e) {
        console.error("Récupération du dépôt :", e);
        message.value = texteErreur(e);
    } finally {
        enCours.value = false;
    }
}
</script>

<template>
    <section v-if="compte && organisateur === compte && depot !== null" id="depot" class="carte">
        <div class="tete-fiche">
            <h2>Dépôt</h2>
            <span class="surtitre">Organisateur</span>
        </div>
        <p>
            Reste <b>{{ formatEther(depot) }} ETH</b> pour payer les inscriptions et les votes.
        </p>
        <button v-if="etat.phase === 'ferme' && depot > 0n" id="recuperer" class="secondaire" :disabled="enCours" @click="recuperer">
            Récupérer le dépôt
        </button>
        <p v-else-if="etat.phase !== 'ferme'" class="aide">Récupérable quand le vote sera fermé.</p>
        <p v-if="message" class="message">{{ message }}</p>
    </section>
</template>
