<!-- Les options du vote : une ligne par option, avec un bouton pour l'enlever. v-model = tableau de textes. -->
<script setup lang="ts">
const options = defineModel<string[]>({ required: true });

function enlever(i: number): void {
    options.value = options.value.filter((_, j) => j !== i);
}
function modifier(i: number, evenement: Event): void {
    const texte = (evenement.target as HTMLInputElement).value;
    options.value = options.value.map((o, j) => (j === i ? texte : o));
}
</script>

<template>
    <div id="options">
        <div v-for="(option, i) in options" :key="i" class="ligne">
            <input class="option" placeholder="Nom de l'option" :value="option" @input="modifier(i, $event)" />
            <button type="button" class="secondaire petit" title="Enlever" @click="enlever(i)">✕</button>
        </div>
    </div>
    <button id="ajouter-option" type="button" class="secondaire petit" @click="options = [...options, '']">+ Ajouter une option</button>
</template>
