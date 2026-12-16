<!-- En bref : la phase (tampon), puis 3 grands chiffres : adresses autorisées, inscrits, votes. -->
<script setup lang="ts">
import type { EtatVote, Phase } from "@/modules/vote/types";

defineProps<{ etat: EtatVote }>();

const textes: Record<Phase, string> = { inscription: "Inscriptions ouvertes", vote: "Vote ouvert", ferme: "Vote fermé" };
const couleurs: Record<Phase, string> = { inscription: "sarcelle", vote: "orange", ferme: "prune" };
</script>

<template>
    <section id="infos" :class="['carte', couleurs[etat.phase]]">
        <div class="tete-fiche">
            <h2>En bref</h2>
        </div>
        <p :class="['tampon', etat.phase]">{{ textes[etat.phase] }}</p>
        <div class="chiffres-bref">
            <div><span>Autorisés</span><b>{{ etat.liste.length }}</b></div>
            <div><span>Inscrits</span><b>{{ etat.inscrits.length }}</b></div>
            <div><span>Votes</span><b>{{ etat.votes.length }}</b></div>
        </div>
    </section>
</template>
