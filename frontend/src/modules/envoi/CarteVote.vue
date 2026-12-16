<!-- Vote (anonyme), visible pendant le vote : signature, choix de l'option, preuve, envoi par ERC-4337, vérification. -->
<script setup lang="ts">
import { computed, ref } from "vue";
import type { Address } from "viem";
import { court } from "@/commun/format";
import { texteErreur } from "@/commun/erreurs";
import { utiliserMessage } from "@/commun/message";
import { racineGroupe } from "@/modules/chaine/contrats";
import { choisirReseau } from "@/modules/portefeuille/metamask";
import { fabriquerPreuve, signerIdentite } from "@/modules/anonymat/identite";
import type { EtatVote } from "@/modules/vote/types";
import { verifierVote } from "./verification";
import { envoyerParErc4337, verifierPaymaster } from "./erc4337";

const props = defineProps<{ etat: EtatVote; compte: Address | null; paymaster: Address | null }>();
// aVote : la page sait maintenant que ce compte a voté (vote réussi, ou nullifier déjà utilisé après sa signature).
const emit = defineEmits<{ change: []; aVote: [] }>();
const message = utiliserMessage();

const choix = ref<number | null>(null);
const enCours = ref(false);
// Le compte dont la page sait qu'il a voté, dans cette session : son vote vient de réussir, ou sa signature
// a montré que son nullifier est déjà utilisé. Après un rechargement, la page ne le sait plus (anonymat).
const aVoteIci = ref<Address | null>(null);
const dejaVote = computed(() => !!props.compte && aVoteIci.value === props.compte);

// L'inscription du compte connecté (null s'il n'est pas inscrit). On vote avec le compte d'inscription :
// il signe seulement (aucune transaction), le vote part ensuite d'un compte de vote neuf.
const inscription = computed(() => props.etat.inscrits.find((i) => i.votant === props.compte) ?? null);

async function voter(): Promise<void> {
    const { compte } = props;
    const empreinteInscrite = inscription.value?.empreinte;
    if (!compte || empreinteInscrite === undefined) return;
    if (choix.value === null) return message.afficher("Choisir une option.", "erreur");

    enCours.value = true;
    try {
        if (!props.paymaster) throw new Error("Le paymaster de ce vote est introuvable. Contactez l'organisateur.");
        const paymaster = props.paymaster;
        await choisirReseau();

        // 1. La même signature qu'à l'inscription redonne l'identité secrète. Sinon : autre compte ou autre portefeuille.
        message.afficher("Signez dans le portefeuille pour retrouver votre identité secrète…");
        const identite = await signerIdentite(compte, props.etat.vote);
        if (identite.commitment !== empreinteInscrite) {
            throw new Error("Cette signature ne correspond pas à l'inscription. Avez-vous changé de portefeuille ?");
        }
        await verifierPaymaster(props.etat.vote, paymaster);

        // 2. La preuve ZK, fabriquée dans ce navigateur.
        message.afficher("Fabrication de la preuve dans ce navigateur… (quelques secondes)");
        const preuve = await fabriquerPreuve({
            identite,
            empreintes: props.etat.inscrits.map((i) => i.empreinte),
            racineSemaphore: await racineGroupe(props.etat.groupe),
            option: BigInt(choix.value),
            scope: props.etat.groupe
        });
        // Son nullifier est déjà dans un vote : ce compte a déjà voté. Rien n'est envoyé ni payé.
        if (props.etat.nullifiersVus.has(BigInt(preuve.nullifier))) {
            aVoteIci.value = compte;
            emit("aVote");
            throw new Error("Ce compte a déjà voté.");
        }

        // 3. L'envoi par ERC-4337, puis la vérification du reçu.
        message.afficher("Envoi du vote au bundler (ERC-4337)…");
        const hash = await envoyerParErc4337(props.etat.vote, paymaster, preuve);
        await verifierVote({ vote: props.etat.vote, hash, nullifier: preuve.nullifier });
        message.afficher(
            "✅ Vote enregistré. Votre adresse n'y apparaît pas.",
            "succes"
        );
        aVoteIci.value = compte;
        emit("aVote");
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
    <section id="vote" class="carte orange">
        <div class="tete-fiche">
            <h2>Vote</h2>
            <span class="surtitre">Étape 2 · anonyme</span>
        </div>

        <p v-if="!compte">Connecter le portefeuille (en haut) avec le <b>compte avec lequel vous vous êtes inscrit</b>.</p>
        <template v-else-if="!inscription">
            <p class="tampon refus">Non inscrit</p>
            <p class="apres-tampon">L'adresse {{ court(compte) }} n'est <b>pas inscrite</b>. Elle ne peut pas voter.</p>
        </template>

        <template v-else-if="dejaVote">
            <p class="tampon ok">A voté</p>
            <p class="apres-tampon">Votre vote est dans l'urne.</p>
        </template>

        <template v-else>
            <ul class="tirets">
                <li>L'adresse <b>{{ court(compte) }}</b> est inscrite.</li>
                <li>Votre signature retrouve votre identité secrète.</li>
                <li>L'organisation paie le vote. Votre adresse n'y apparaît pas.</li>
            </ul>

            <fieldset class="bulletin">
                <legend>Bulletin · cocher une seule case</legend>
                <label v-for="(o, i) in etat.options" :key="i" :class="['case-vote', { choisie: choix === i }]">
                    <input v-model="choix" type="radio" name="choix" :value="i" />
                    {{ o }}
                </label>
            </fieldset>

            <button id="voter" class="large" :disabled="enCours || !paymaster" @click="voter">Glisser dans l'urne</button>
            <p v-if="!paymaster" class="message avertissement">
                Le paymaster de ce vote est introuvable. Contactez l'organisateur.
            </p>
        </template>
    </section>
</template>
