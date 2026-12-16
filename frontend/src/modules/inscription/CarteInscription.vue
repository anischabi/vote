<!-- Inscription (non anonyme), visible avant le début du vote. -->
<script setup lang="ts">
import { computed, ref } from "vue";
import type { Address } from "viem";
import { court } from "@/commun/format";
import { texteErreur } from "@/commun/erreurs";
import { utiliserMessage } from "@/commun/message";
import { choisirReseau } from "@/modules/portefeuille/metamask";
import type { EtatVote } from "@/modules/vote/types";
import { inscrire } from "./inscription";

const props = defineProps<{ etat: EtatVote; compte: Address | null; paymaster: Address | null }>();
const emit = defineEmits<{ change: [] }>();
const message = utiliserMessage();
const enCours = ref(false);

type Situation = "deconnecte" | "inscrit" | "hors-liste" | "autorise";

// Où en est le compte connecté ? (une seule valeur, pour un seul affichage)
const situation = computed((): Situation => {
    const { compte, etat } = props;
    if (!compte) return "deconnecte";
    if (etat.inscrits.some((i) => i.votant === compte)) return "inscrit";
    if (!etat.liste.includes(compte)) return "hors-liste";
    return "autorise";
});

async function clic(): Promise<void> {
    if (!props.compte) return;
    enCours.value = true;
    try {
        if (!props.paymaster) throw new Error("Le paymaster de ce vote est introuvable. Contactez l'organisateur.");
        await choisirReseau();
        await inscrire({ etat: props.etat, compte: props.compte, paymaster: props.paymaster }, (t) => message.afficher(t));
        message.afficher("✅ Inscription enregistrée, payée par l'organisation.", "succes");
    } catch (e) {
        console.error("Inscription ou vote :", e);
        message.afficher(texteErreur(e), "erreur");
    } finally {
        enCours.value = false;
        emit("change");
    }
}
</script>

<template>
    <section id="inscription" class="carte sarcelle">
        <div class="tete-fiche">
            <h2>Inscription</h2>
            <span class="surtitre">Étape 1 · publique</span>
        </div>
        <p v-if="!compte">Connecter le portefeuille (en haut) avec le <b>compte d'inscription</b>.</p>

        <template v-else-if="situation === 'inscrit'">
            <p class="tampon ok">Inscrit</p>
            <p class="apres-tampon">L'adresse {{ court(compte) }} est inscrite.</p>
            <p class="aide">Revenez avec ce compte quand le vote ouvrira.</p>
        </template>

        <template v-else-if="situation === 'hors-liste'">
            <p class="tampon refus">Non autorisé</p>
            <p class="apres-tampon">L'adresse {{ court(compte) }} n'est <b>pas dans la liste</b> des adresses autorisées.</p>
        </template>

        <template v-else>
            <ul class="tirets">
                <li>L'adresse <b>{{ court(compte) }}</b> est autorisée.</li>
                <li>Votre signature crée votre identité secrète.</li>
                <li>L'organisation paie l'inscription.</li>
            </ul>
            <p class="aide">Tout le monde verra que cette adresse s'est inscrite. Personne ne verra son vote.</p>
            <button id="inscrire" class="large" :disabled="enCours || !paymaster" @click="clic">M'inscrire</button>
            <p v-if="!paymaster" class="message avertissement">
                Le paymaster de ce vote est introuvable. Contactez l'organisateur.
            </p>
        </template>
    </section>
</template>
