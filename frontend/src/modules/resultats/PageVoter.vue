<!-- Voter (#/voter) : les votes en cours (inscription ou vote), de toutes les organisations.
     Un clic ouvre la page du vote, où le paymaster est retrouvé tout seul. -->
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from "vue";
import { quand } from "@/commun/format";
import { texteErreur } from "@/commun/erreurs";
import { listerVotes, type ResumeVote } from "@/modules/chaine/votes";

const votes = shallowRef<ResumeVote[] | null>(null);
const erreur = ref("");
// Les votes en cours, du plus récent au plus ancien.
const enCours = computed(() => votes.value?.filter((v) => v.phase !== "ferme").sort((a, b) => Number(b.debut - a.debut)) ?? null);

async function charger(): Promise<void> {
    try {
        votes.value = await listerVotes();
        erreur.value = "";
    } catch (e) {
        erreur.value = texteErreur(e);
    }
}
// La liste se relit toute seule toutes les 15 secondes (nouveaux votes, changements de phase).
let minuterie: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
    charger();
    minuterie = setInterval(charger, 15_000);
});
onUnmounted(() => clearInterval(minuterie));
</script>

<template>
    <p class="surtitre">Voter</p>
    <h1>Votes en cours</h1>
    <p class="sous-titre ligne-sous-titre">
        <span>Choisir un vote, puis se connecter.</span>
        <button id="rafraichir-liste" class="secondaire petit bouton-rafraichir" @click="charger">Rafraîchir</button>
    </p>

    <section v-if="erreur" class="carte"><p class="message erreur">{{ erreur }}</p></section>
    <section v-else-if="!enCours" class="carte"><span class="surtitre">Recherche des votes…</span></section>
    <section v-else-if="enCours.length === 0" class="carte"><p>Aucun vote en cours.</p></section>

    <div v-else id="liste-votes-en-cours" class="grille-deux">
        <RouterLink
            v-for="v in enCours"
            :key="v.vote"
            :to="`/vote/${v.vote}`"
            :class="['carte', v.phase === 'inscription' ? 'sarcelle' : 'orange', 'vote-liste']"
            :title="`Contrat du vote ${v.vote}, organisateur ${v.organisateur}`"
        >
            <h2>{{ v.titre }}</h2>
            <p class="options-liste">{{ v.options.join(" · ") }}</p>
            <p class="ligne-phase">
                <span :class="['tampon', v.phase]">{{ v.phase === "inscription" ? "Inscription" : "Vote" }}</span>
                jusqu'à {{ quand(v.phase === "inscription" ? v.debut : v.fin) }}
            </p>
        </RouterLink>
    </div>
</template>
