<!-- En-tête commun : titre, réseau, compte connecté et son solde, bouton de connexion. -->
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { formatEther } from "viem";
import { ICONE_RESEAU, NOM_RESEAU } from "@/config";
import { court } from "@/commun/format";
import { texteErreur } from "@/commun/erreurs";
import { useCompte } from "./useCompte";
import IconeReseau from "./IconeReseau.vue";
import AvatarCompte from "./AvatarCompte.vue";

const { compte, solde, connecter } = useCompte();

// Menu : Accueil, Organiser, Voter (votes en cours), Résultats ▾ (En cours / Fermés).
const route = useRoute();
const resultatsOuvert = ref(false);
const menuResultats = ref<HTMLElement | null>(null);
// Le petit menu se ferme quand on change de page, ou quand on clique ailleurs.
watch(() => route.fullPath, () => (resultatsOuvert.value = false));
function clicAilleurs(e: MouseEvent): void {
    if (menuResultats.value && !menuResultats.value.contains(e.target as Node)) resultatsOuvert.value = false;
}
onMounted(() => document.addEventListener("click", clicAilleurs));
onUnmounted(() => document.removeEventListener("click", clicAilleurs));
const actif = (nom: string): boolean => {
    const n = String(route.name ?? "");
    return nom === "voter" ? n === "voter" || n === "vote" : nom === "resultats" ? n.startsWith("resultats") : n === nom;
};

// Solde en ETH, 3 décimales ; « … » pendant la lecture.
const texteSolde = computed(() =>
    solde.value === null ? "…" : Number(formatEther(solde.value)).toFixed(solde.value < 10n ** 15n ? 5 : 3) // sous 0,001 ETH : 5 décimales
);

async function clic(): Promise<void> {
    try {
        await connecter();
    } catch (e) {
        console.error("Connexion du portefeuille :", e);
        alert(texteErreur(e));
    }
}
</script>

<template>
    <header class="entete">
        <div class="entete-interieur">
            <RouterLink class="logo" to="/"><span class="sceau" aria-hidden="true">✕</span>Vote anonyme</RouterLink>
            <div class="compte">
                <span id="entete-compte" class="pastille" :title="compte ?? ''">
                    <span id="entete-reseau" class="reseau" :class="ICONE_RESEAU">
                        <IconeReseau :icone="ICONE_RESEAU" />
                        <span class="pastille-texte"><small>Réseau</small>{{ NOM_RESEAU }}</span>
                    </span>
                    <template v-if="compte">
                        <span class="pastille-adresse">
                            <AvatarCompte :adresse="compte" />
                            <span class="pastille-texte"><small>Adresse</small>{{ court(compte) }}</span>
                        </span>
                        <span class="pastille-solde">
                            <IconeReseau icone="ethereum" />
                            <span class="pastille-texte"><small>Solde</small>{{ texteSolde }} ETH</span>
                        </span>
                    </template>
                    <span v-else class="pastille-adresse">Non connecté</span>
                </span>
                <button id="entete-bouton" class="secondaire petit" @click="clic">
                    {{ compte ? "Changer de compte" : "Connecter le portefeuille" }}
                </button>
            </div>
        </div>
        <nav id="menu" class="menu">
            <RouterLink to="/" :class="{ actif: actif('accueil') }">Accueil</RouterLink>
            <RouterLink to="/organiser" :class="{ actif: actif('organiser') }">Organiser</RouterLink>
            <RouterLink to="/voter" :class="{ actif: actif('voter') }">Voter</RouterLink>
            <div ref="menuResultats" class="menu-deroulant">
                <!-- « Résultats » : tous les votes. « ▾ » : choisir En cours ou Fermés. -->
                <RouterLink :to="{ path: '/resultats', query: { onglet: 'tous' } }" :class="{ actif: actif('resultats') }">Résultats</RouterLink>
                <button id="menu-resultats" type="button" class="fleche" :class="{ actif: actif('resultats') }" :aria-expanded="resultatsOuvert" aria-label="Choisir En cours ou Fermés" @click="resultatsOuvert = !resultatsOuvert">▾</button>
                <div v-if="resultatsOuvert" class="menu-liste">
                    <RouterLink :to="{ path: '/resultats', query: { onglet: 'tous' } }">Tous</RouterLink>
                    <RouterLink :to="{ path: '/resultats', query: { onglet: 'en-cours' } }">En cours</RouterLink>
                    <RouterLink :to="{ path: '/resultats', query: { onglet: 'fermes' } }">Fermés</RouterLink>
                </div>
            </div>
        </nav>
    </header>
</template>
