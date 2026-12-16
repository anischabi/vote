<!-- La page du vote est un isoloir.
     Rideau FERMÉ (cadenas) : pas de portefeuille, adresse hors liste, ou adresse pas inscrite quand le vote est ouvert.
     Rideau OUVERT : l'action du moment, avec le cadenas ouvert (inscription) ou l'urne (vote) à droite.
     Vote fermé : l'urne est scellée, place aux résultats. -->
<script setup lang="ts">
import { computed } from "vue";
import type { Address } from "viem";
import { court } from "@/commun/format";
import DessinPixel from "@/commun/DessinPixel.vue";
import type { EtatVote } from "./types";

const props = defineProps<{ etat: EtatVote; compte: Address | null }>();

type Situation = "deconnecte" | "hors-liste" | "inscription-fermee" | "ouvert" | "ferme";
const situation = computed((): Situation => {
    const { etat, compte } = props;
    if (etat.phase === "ferme") return "ferme";
    if (!compte) return "deconnecte";
    if (!etat.liste.includes(compte)) return "hors-liste";
    const inscrite = etat.inscrits.some((i) => i.votant === compte);
    if (etat.phase === "vote" && !inscrite) return "inscription-fermee";
    return "ouvert";
});

const CADENAS = ["..XXXXX..", ".X.....X.", ".X.....X.", "XXXXXXXXX", "XXXX.XXXX", "XXX...XXX", "XXXX.XXXX", "XXXX.XXXX", "XXXXXXXXX"];
// L'urne : une boîte avec une fente sur le couvercle, un bulletin qui y entre, et une croix de vote sur la face.
const URNE = [
    ".....XXXX.....",
    ".....X..X.....",
    ".....X..X.....",
    "XXXXXXXXXXXXXX",
    "X....XXXX....X",
    "XXXXXXXXXXXXXX",
    ".X..........X.",
    ".X..........X.",
    ".X...X..X...X.",
    ".X....XX....X.",
    ".X....XX....X.",
    ".X...X..X...X.",
    ".X..........X.",
    ".XXXXXXXXXXXX."
];
// Inscription : le même cadenas, OUVERT (l'anse est levée), parce que l'adresse est dans la liste de l'organisateur.
const CADENAS_OUVERT = [
    "..XXXXX..",
    ".X.....X.",
    ".X.....X.",
    ".X.......",
    ".X.......",
    "XXXXXXXXX",
    "XXXX.XXXX",
    "XXX...XXX",
    "XXXX.XXXX",
    "XXXX.XXXX",
    "XXXXXXXXX"
];
// Vote fermé : la même urne, sans bulletin, la fente barrée.
const URNE_SCELLEE = [
    "XXXXXXXXXXXXXX",
    "X....XXXX....X",
    "XXXXXXXXXXXXXX",
    ".X..........X.",
    ".X..........X.",
    ".X...X..X...X.",
    ".X....XX....X.",
    ".X....XX....X.",
    ".X...X..X...X.",
    ".X..........X.",
    ".XXXXXXXXXXXX."
];
</script>

<template>
    <section id="isoloir" :class="['isoloir', situation === 'ouvert' ? 'ouvert' : 'ferme']">
        <!-- Rideau fermé -->
        <div v-if="situation !== 'ouvert'" class="rideau">
            <DessinPixel :lignes="situation === 'ferme' ? URNE_SCELLEE : CADENAS" class="grand-dessin" />
            <template v-if="situation === 'deconnecte'">
                <p class="titre-rideau">Isoloir</p>
                <p>Connectez votre portefeuille pour entrer.</p>
            </template>
            <template v-else-if="situation === 'hors-liste'">
                <p class="titre-rideau">Accès réservé</p>
                <p>L'adresse <b>{{ court(compte!) }}</b> n'est pas dans la liste de ce vote.</p>
            </template>
            <template v-else-if="situation === 'inscription-fermee'">
                <p class="titre-rideau">Accès réservé</p>
                <p>L'adresse <b>{{ court(compte!) }}</b> ne s'est pas inscrite à temps.</p>
            </template>
            <template v-else>
                <p class="titre-rideau">Urne scellée</p>
                <p>Ce vote est terminé.</p>
            </template>
            <RouterLink role="button" class="secondaire" :to="`/resultats/${etat.vote}`">Voir les résultats →</RouterLink>
        </div>

        <!-- Rideau ouvert : l'action à gauche, l'urne à droite -->
        <div v-else class="cabine">
            <div class="cabine-action"><slot /></div>
            <!-- À droite : le cadenas ouvert pendant l'inscription (l'adresse est dans la liste), l'urne pendant le vote. -->
            <div class="cabine-urne">
                <DessinPixel :lignes="etat.phase === 'inscription' ? CADENAS_OUVERT : URNE" :class="['grand-dessin', { deverrouille: etat.phase === 'inscription' }]" />
                <span v-if="etat.phase === 'inscription'" class="dans-liste">✓ Dans la liste de l'organisateur</span>
                <span v-else>Urne</span>
            </div>
        </div>
    </section>
</template>
