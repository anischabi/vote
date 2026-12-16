<!-- La ligne du temps du vote, à l'échelle : 3 segments (inscription, vote, clôture), un repère « maintenant »,
     et seulement 2 dates, aux frontières (début et fin du vote). -->
<script setup lang="ts">
import { computed } from "vue";
import { heure, jour } from "@/commun/format";
import type { EtatVote, Phase } from "./types";
import { proportionsFrise } from "./frise";

const props = defineProps<{ etat: EtatVote }>();

const ordre: Phase[] = ["inscription", "vote", "ferme"];
const segments = computed(() => {
    const actuel = ordre.indexOf(props.etat.phase);
    return [
        { nom: "Inscription", couleur: "sarcelle" },
        { nom: "Vote", couleur: "orange" },
        { nom: "Clôture", couleur: "prune" }
    ].map((s, i) => ({ ...s, etat: i < actuel ? "passe" : i === actuel ? "actuel" : "a-venir" }));
});

// Les segments à l'échelle du temps (voir frise.ts), et la position de « maintenant ».
const frise = computed(() => proportionsFrise(props.etat.creation, props.etat.debut, props.etat.fin, props.etat.maintenant));
const colonnes = computed(() => frise.value.largeurs.map((l) => `${l}fr`).join(" "));

// Le jour n'est écrit qu'une fois s'il est le même au début et à la fin.
const memeJour = computed(() => jour(props.etat.debut) === jour(props.etat.fin));
</script>

<template>
    <div id="frise" class="frise">
        <div class="frise-repere" :style="{ left: frise.repere + '%' }">▼ maintenant</div>
        <div class="frise-barre" :style="{ gridTemplateColumns: colonnes }">
            <div v-for="s in segments" :key="s.nom" :class="['frise-segment', s.couleur, s.etat]"></div>
        </div>
        <div class="frise-noms" :style="{ gridTemplateColumns: colonnes }">
            <span v-for="s in segments" :key="s.nom" :class="s.etat">{{ s.nom }}</span>
        </div>
        <div :class="['frise-dates', { 'deux-lignes': !memeJour }]">
            <span :style="{ left: frise.largeurs[0] + '%' }">{{ heure(etat.debut) }}<small v-if="!memeJour">{{ jour(etat.debut) }}</small></span>
            <span :style="{ left: frise.largeurs[0] + frise.largeurs[1] + '%' }">{{ heure(etat.fin) }}<small v-if="!memeJour">{{ jour(etat.fin) }}</small></span>
        </div>
        <p v-if="memeJour" class="frise-jour">{{ jour(etat.debut) }}</p>
    </div>
</template>
