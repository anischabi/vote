<!-- Résultats d'un vote (#/resultats/0x…) : public, sans portefeuille. Phase, résultats, registre, détail et contrôles.
     Relu toutes les 10 secondes. -->
<script setup lang="ts">
import { onMounted, onUnmounted } from "vue";
import { getAddress, isAddress, zeroAddress } from "viem";
import { court } from "@/commun/format";
import { useVote } from "@/modules/vote/useVote";
import FriseVote from "@/modules/vote/FriseVote.vue";
import EnBref from "./EnBref.vue";
import ResultatsVote from "@/modules/vote/ResultatsVote.vue";
import DetailsVote from "./DetailsVote.vue";
import CarteDepot from "./CarteDepot.vue";
import FilAriane from "@/commun/FilAriane.vue";

const props = defineProps<{ adresse: string }>();
const valide = isAddress(props.adresse, { strict: false });
const vote = valide ? getAddress(props.adresse) : zeroAddress;
const { etat, erreur, charger } = useVote(vote);

let minuterie: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
    if (!valide) return;
    charger();
    minuterie = setInterval(charger, 10_000);
});
onUnmounted(() => clearInterval(minuterie));
</script>

<template>
    <FilAriane :retour="{ nom: 'Résultats', vers: '/resultats' }" />
    <h1>{{ etat?.titre ?? "Résultats du vote" }}</h1>
    <section v-if="!valide" id="infos" class="carte">Adresse du vote invalide (#/resultats/0x…).</section>
    <template v-else>
        <p class="sous-titre ligne-sous-titre">
            <span>
                Contrat du vote <span class="adresse" :title="vote">{{ court(vote) }}</span>
            </span>
            <button id="rafraichir" class="secondaire petit bouton-rafraichir" @click="charger">Rafraîchir</button>
        </p>
        <section v-if="erreur" class="carte">
            <p class="message erreur">{{ erreur }}</p>
        </section>
        <section v-else-if="!etat" id="infos" class="carte"><span class="surtitre">Chargement…</span></section>
        <template v-else>
            <FriseVote :etat="etat" />
            <div class="colonnes">
                <div>
                    <ResultatsVote :etat="etat" />
                    <DetailsVote :etat="etat" />
                </div>
                <aside class="colonne-droite">
                    <EnBref :etat="etat" />
                    <CarteDepot :etat="etat" />
                </aside>
            </div>
        </template>
    </template>
</template>
