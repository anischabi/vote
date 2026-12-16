<script setup lang="ts">
// Un petit dessin en pixels : chaque « X » de `lignes` est un pixel de la couleur du texte. Rien n'est téléchargé.
import { computed } from "vue";

const props = defineProps<{ lignes: string[] }>();
const pixels = computed(() => props.lignes.flatMap((ligne, y) => [...ligne].flatMap((c, x) => (c === "X" ? [{ x, y }] : []))));
</script>

<template>
    <svg class="dessin-pixel" :viewBox="`0 0 ${lignes[0]!.length} ${lignes.length}`" shape-rendering="crispEdges" aria-hidden="true">
        <rect v-for="p in pixels" :key="`${p.x}-${p.y}`" :x="p.x" :y="p.y" width="1" height="1" fill="currentColor" />
    </svg>
</template>
