<!-- Les résultats, toujours visibles : publics en direct pendant le vote. Une couleur par option. -->
<script setup lang="ts">
import { computed } from "vue";
import type { EtatVote } from "./types";

const props = defineProps<{ etat: EtatVote }>();
const total = computed(() => props.etat.resultats.reduce((a, b) => a + b, 0n));
// Part de chaque option, en pourcentage entier (0 s'il n'y a encore aucun vote).
const parts = computed(() => props.etat.resultats.map((n) => (total.value ? Math.round((100 * Number(n)) / Number(total.value)) : 0)));
</script>

<template>
    <section id="resultats" class="carte moutarde">
        <div class="tete-fiche">
            <h2>Résultats {{ etat.phase === "ferme" ? "finaux" : "en direct" }}</h2>
        </div>
        <div v-for="(o, i) in etat.options" :key="i" :class="['resultat', `c${i % 6}`]">
            <div class="tete-resultat">
                <span>{{ o }} : <b>{{ etat.resultats[i] }}</b> voix</span>
                <span class="pourcent">{{ parts[i] }} %</span>
            </div>
            <div class="jauge"><div :style="{ width: parts[i] + '%' }"></div></div>
        </div>
    </section>
</template>
