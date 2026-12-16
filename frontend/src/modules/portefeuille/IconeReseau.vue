<script setup lang="ts">
// Petite icône en pixels du réseau : enclume pour Anvil, losange d'Ethereum pour Sepolia.
// Dessinée ici (aucune image téléchargée). Chaque « X » est un pixel.
import { computed } from "vue";

const props = defineProps<{ icone: "anvil" | "ethereum" }>();

const DESSINS: Record<"anvil" | "ethereum", string[]> = {
    anvil: [
        "XXXXXXXXXX",
        "..XXXXXXXX",
        ".....XXXX.",
        ".....XXXX.",
        "...XXXXXXX",
        "..XXXXXXXX"
    ],
    ethereum: [
        "...X...",
        "..XXX..",
        ".XXXXX.",
        "XXXXXXX",
        ".XXXXX.",
        "XX...XX",
        ".XXXXX.",
        "..XXX..",
        "...X..."
    ]
};

const lignes = computed(() => DESSINS[props.icone]);
const pixels = computed(() =>
    lignes.value.flatMap((ligne, y) => [...ligne].flatMap((c, x) => (c === "X" ? [{ x, y }] : [])))
);
</script>

<template>
    <svg
        class="icone-reseau"
        :viewBox="`0 0 ${lignes[0]!.length} ${lignes.length}`"
        shape-rendering="crispEdges"
        aria-hidden="true"
    >
        <rect v-for="p in pixels" :key="`${p.x}-${p.y}`" :x="p.x" :y="p.y" width="1" height="1" fill="currentColor" />
    </svg>
</template>
