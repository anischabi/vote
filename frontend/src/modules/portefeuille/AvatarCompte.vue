<script setup lang="ts">
// Petit motif en pixels tiré de l'adresse, pour reconnaître d'un coup d'œil le compte connecté
// (organisateur, Alice, Bob…). Même adresse = même motif. Calculé ici, rien n'est téléchargé.
import { computed } from "vue";
import { keccak256, type Address } from "viem";

const props = defineProps<{ adresse: Address }>();

// Grille 5 × 5 symétrique : les 3 premières colonnes viennent du hash, les 2 dernières en miroir.
const pixels = computed(() => {
    const hash = keccak256(props.adresse.toLowerCase() as Address);
    const resultat: { x: number; y: number }[] = [];
    for (let y = 0; y < 5; y++) {
        for (let x = 0; x < 3; x++) {
            const octet = parseInt(hash.slice(2 + (y * 3 + x) * 2, 4 + (y * 3 + x) * 2), 16);
            if (octet >= 128) {
                resultat.push({ x, y });
                if (x < 2) resultat.push({ x: 4 - x, y });
            }
        }
    }
    return resultat;
});
</script>

<template>
    <svg class="avatar-compte" viewBox="-1 -1 7 7" shape-rendering="crispEdges" aria-hidden="true">
        <rect v-for="p in pixels" :key="`${p.x}-${p.y}`" :x="p.x" :y="p.y" width="1" height="1" fill="currentColor" />
    </svg>
</template>
