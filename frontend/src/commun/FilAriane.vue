<!-- Retour vers la liste d'où l'on vient (ex. « ← Voter »), au-dessus du titre du vote. -->
<script setup lang="ts">
defineProps<{ retour: { nom: string; vers: string } }>();
</script>

<template>
    <nav id="fil-ariane" class="fil-ariane" aria-label="Fil d'Ariane">
        <RouterLink :to="retour.vers">← {{ retour.nom }}</RouterLink>
    </nav>
</template>
