<!-- Tous les votes de la plateforme (#/resultats), de toutes les organisations : public, sans portefeuille.
     Trouvés dans les logs de Semaphore (voir chaine/votes.ts). Un clic ouvre les résultats d'un vote. -->
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import { useRoute } from "vue-router";
import { quand } from "@/commun/format";
import { texteErreur } from "@/commun/erreurs";
import { listerVotes, type ResumeVote } from "@/modules/chaine/votes";
import type { Phase } from "@/modules/vote/types";

const votes = shallowRef<ResumeVote[] | null>(null);
const erreur = ref("");
// Trois onglets : tous les votes, ceux en cours (inscription ou vote), ceux fermés. Du plus récent au plus ancien.
// L'onglet peut venir du menu Résultats ▾ (#/resultats?onglet=fermes).
const route = useRoute();
type Onglet = "tous" | "en-cours" | "fermes";
const ongletDemande = (): Onglet => (route.query.onglet === "fermes" || route.query.onglet === "en-cours" ? route.query.onglet : "tous");
const onglet = ref<Onglet>(ongletDemande());
watch(() => route.query.onglet, () => (onglet.value = ongletDemande()));
const tries = computed(() => [...(votes.value ?? [])].sort((a, b) => Number(b.debut - a.debut)));
const enCours = computed(() => tries.value.filter((v) => v.phase !== "ferme"));
const fermes = computed(() => tries.value.filter((v) => v.phase === "ferme"));
const affiches = computed(() => (onglet.value === "tous" ? tries.value : onglet.value === "en-cours" ? enCours.value : fermes.value));

const textes: Record<Phase, string> = { inscription: "Inscription", vote: "Vote", ferme: "Fermé" };
const couleurs: Record<Phase, string> = { inscription: "sarcelle", vote: "orange", ferme: "prune" };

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
    <p class="surtitre">Résultats</p>
    <h1>Tous les votes</h1>
    <p class="sous-titre ligne-sous-titre">
        <span>Tous les votes, de toutes les organisations.</span>
        <button id="rafraichir-liste" class="secondaire petit bouton-rafraichir" @click="charger">Rafraîchir</button>
    </p>

    <div v-if="votes" class="onglets">
        <button id="onglet-tous" :class="{ actif: onglet === 'tous' }" @click="onglet = 'tous'">
            Tous <span class="nombre-onglet">{{ tries.length }}</span>
        </button>
        <button id="onglet-en-cours" :class="{ actif: onglet === 'en-cours' }" @click="onglet = 'en-cours'">
            En cours <span class="nombre-onglet">{{ enCours.length }}</span>
        </button>
        <button id="onglet-fermes" :class="{ actif: onglet === 'fermes' }" @click="onglet = 'fermes'">
            Fermés <span class="nombre-onglet">{{ fermes.length }}</span>
        </button>
    </div>

    <section v-if="erreur" class="carte"><p class="message erreur">{{ erreur }}</p></section>
    <section v-else-if="!votes" class="carte"><span class="surtitre">Recherche des votes…</span></section>
    <section v-else-if="affiches.length === 0" class="carte"><p>Aucun vote ici pour l'instant.</p></section>

    <div v-else id="liste-votes" class="grille-deux">
        <RouterLink
            v-for="v in affiches"
            :key="v.vote"
            :to="`/resultats/${v.vote}`"
            :class="['carte', couleurs[v.phase], 'vote-liste']"
            :title="`Contrat du vote ${v.vote}, organisateur ${v.organisateur}`"
        >
            <h2>{{ v.titre }}</h2>
            <p class="ligne-phase">
                <span :class="['tampon', v.phase]">{{ textes[v.phase] }}</span>
                {{ v.phase === "ferme" ? `le ${quand(v.fin)}` : `jusqu'à ${quand(v.phase === "inscription" ? v.debut : v.fin)}` }}
            </p>
            <p class="resume-resultats">
                <span v-for="(o, i) in v.options" :key="i">{{ o }} : <b>{{ v.resultats[i] }}</b></span>
            </p>
        </RouterLink>
    </div>
</template>
