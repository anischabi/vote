<!-- Page des votants (#/vote/0x…) : assemble les modules vote, inscription, envoi et anonymat. -->
<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { getAddress, isAddress, zeroAddress } from "viem";
import { court } from "@/commun/format";
import { fournirMessage } from "@/commun/message";
import BoiteMessage from "@/commun/BoiteMessage.vue";
import FilAriane from "@/commun/FilAriane.vue";
import { useCompte } from "@/modules/portefeuille/useCompte";
import CarteInscription from "@/modules/inscription/CarteInscription.vue";
import CarteVote from "@/modules/envoi/CarteVote.vue";
import { retrouverPaymaster } from "@/modules/chaine/votes";
import { useVote } from "./useVote";
import FriseVote from "./FriseVote.vue";
import IsoloirVote from "./IsoloirVote.vue";

const props = defineProps<{ adresse: string }>();
const valide = isAddress(props.adresse, { strict: false });
// Adresse invalide : rien n'est chargé (zeroAddress évite des types « ou null » partout).
const vote = valide ? getAddress(props.adresse) : zeroAddress;
// Le paymaster du vote : il paie les inscriptions et les votes envoyés par ERC-4337.
// Retrouvé par la page (voir chaine/votes.ts). Un lien avec ?paymaster=0x… marche aussi.
const parametre = useRoute().query.paymaster;
const paymaster = ref(typeof parametre === "string" && isAddress(parametre, { strict: false }) ? getAddress(parametre) : null);

const message = fournirMessage();
const { compte, rafraichirSolde } = useCompte();
const { etat, erreur, charger } = useVote(vote);

// Après une inscription ou un vote : relire la chaîne et le solde.
async function apresAction(): Promise<void> {
    await charger();
    await rafraichirSolde();
}

// Un changement de compte efface l'ancien message (il parlait peut-être de l'autre compte).
watch(compte, () => message.effacer());
// Idem quand la phase change (ex. « Inscription enregistrée » n'a plus de sens une fois le vote ouvert).
watch(
    () => etat.value?.phase,
    (nouvelle, ancienne) => {
        if (ancienne && nouvelle !== ancienne) message.effacer();
    }
);

// La page se relit toute seule toutes les 10 secondes : la ligne du temps avance, et la carte
// passe d'elle-même de l'inscription au vote. Lecture seulement (rien n'est signé ni envoyé).
let minuterie: ReturnType<typeof setInterval> | undefined;
onUnmounted(() => clearInterval(minuterie));

onMounted(async () => {
    if (!valide) return;
    charger();
    minuterie = setInterval(charger, 10_000);
    if (!paymaster.value) paymaster.value = await retrouverPaymaster(vote).catch(() => null);
});
</script>

<template>
    <FilAriane :retour="{ nom: 'Voter', vers: '/voter' }" />
    <h1>{{ etat?.titre ?? "Vote anonyme" }}</h1>
    <section v-if="!valide" id="infos" class="carte">Adresse du vote invalide dans le lien (#/vote/0x…).</section>
    <template v-else>
        <p class="sous-titre ligne-sous-titre">
            <span>
                Contrat du vote <span class="adresse" :title="vote">{{ court(vote) }}</span>
            </span>
            <button id="rafraichir" class="secondaire petit bouton-rafraichir" @click="charger">Rafraîchir</button>
        </p>
        <section v-if="erreur" id="infos" class="carte">
            <p class="message erreur">{{ erreur }}</p>
            <button id="reessayer" class="secondaire petit" @click="charger">Réessayer</button>
        </section>
        <section v-else-if="!etat" id="infos" class="carte"><span class="surtitre">Chargement…</span></section>
        <div v-else class="page-vote">
            <FriseVote :etat="etat" />
            <IsoloirVote :etat="etat" :compte="compte">
                <CarteInscription v-if="etat.phase === 'inscription'" :etat="etat" :compte="compte" :paymaster="paymaster" @change="apresAction" />
                <CarteVote v-if="etat.phase === 'vote'" :etat="etat" :compte="compte" :paymaster="paymaster" @change="apresAction" />
            </IsoloirVote>
            <BoiteMessage />
        </div>
        <BoiteMessage v-if="erreur || !etat" />
    </template>
</template>
