<!-- Cadre commun : l'en-tête (compte du portefeuille), puis la page choisie par le routeur. -->
<script setup lang="ts">
import EnteteApp from "@/modules/portefeuille/EnteteApp.vue";
</script>

<template>
    <EnteteApp />
    <main>
        <!-- :key : une nouvelle page à chaque changement d'adresse (ex. un autre vote). -->
        <RouterView :key="$route.fullPath" />
    </main>
    <footer class="pied">Vote anonyme · preuve ZK (Semaphore) · inscription et vote payés par l'organisation (ERC-4337) · Projet MGL850, ÉTS</footer>
</template>
