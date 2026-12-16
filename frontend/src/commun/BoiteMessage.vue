<!-- Affiche le message de la page. Texte simple (jamais de HTML venu de la blockchain). -->
<script setup lang="ts">
import { utiliserMessage } from "./message";

const { etat } = utiliserMessage();
</script>

<template>
    <div id="message" :class="['message', etat.genre]">
        <template v-if="etat.texte">
            <span style="white-space: pre-line">{{ etat.texte }}</span>
            <template v-if="etat.lien">
                <br />
                <RouterLink :to="etat.lien.vers">{{ etat.lien.texte }}</RouterLink>
            </template>
        </template>
    </div>
</template>
