<!-- Le détail d'un vote, pour le vérifier : les votants autorisés (inscrit ou non), les votes, puis les contrôles.
     Trois tableaux à cases. Un motif par adresse, une pastille par vote, un lien ↗ vers la transaction (Etherscan sur Sepolia). -->
<script setup lang="ts">
import { computed } from "vue";
import type { Hex } from "viem";
import { RESEAU } from "@/config";
import { court } from "@/commun/format";
import AvatarCompte from "@/modules/portefeuille/AvatarCompte.vue";
import { controlesVote } from "@/modules/vote/controles";
import type { EtatVote } from "@/modules/vote/types";

const props = defineProps<{ etat: EtatVote }>();
const controles = computed(() => controlesVote(props.etat));
// Lien vers l'explorateur du réseau (Etherscan sur Sepolia). Aucun sur anvil.
const explorateur = RESEAU.blockExplorers?.default.url ?? null;
const lienTx = (hash: Hex): string | null => (explorateur ? `${explorateur}/tx/${hash}` : null);
// Une ligne par adresse autorisée, avec la transaction de son inscription (null si elle ne s'est pas inscrite).
const votants = computed(() =>
    props.etat.liste.map((adresse) => ({
        adresse,
        transaction: props.etat.inscrits.find((i) => i.votant === adresse)?.transaction ?? null
    }))
);
</script>

<template>
    <section id="details" class="carte">
        <div class="tete-fiche">
            <h2>Vérification</h2>
        </div>

        <table id="votants" class="tableau-cases">
            <thead>
                <tr><th>Adresses autorisées</th><th>Inscrite</th></tr>
            </thead>
            <tbody>
                <tr v-for="v in votants" :key="v.adresse" :title="v.adresse">
                    <td class="avec-motif"><AvatarCompte :adresse="v.adresse" />{{ court(v.adresse) }}</td>
                    <td>
                        <span class="case-controle">{{ v.transaction ? "✓" : "" }}</span>
                        <a v-if="v.transaction && lienTx(v.transaction)" :href="lienTx(v.transaction)!" target="_blank" rel="noopener" title="Voir la transaction">↗</a>
                    </td>
                </tr>
            </tbody>
        </table>

        <table v-if="etat.votes.length" id="votes" class="tableau-cases">
            <thead>
                <tr><th>Votes</th><th>Option</th></tr>
            </thead>
            <tbody>
                <tr v-for="(v, n) in etat.votes" :key="v.transaction">
                    <td>Vote {{ n + 1 }}</td>
                    <td>
                        <span :class="['pastille-option', `c${Number(v.option) % 6}`]">{{ etat.options[Number(v.option)] }}</span>
                        <a v-if="lienTx(v.transaction)" :href="lienTx(v.transaction)!" target="_blank" rel="noopener" title="Voir la transaction">↗</a>
                    </td>
                </tr>
            </tbody>
        </table>

        <table id="controles" class="tableau-cases controles">
            <thead>
                <tr><th>Contrôle</th><th></th></tr>
            </thead>
            <tbody>
                <tr v-for="c in controles" :key="c.etiquette" :class="c.ok ? 'ok' : 'alerte'" :title="c.texte">
                    <td>{{ c.etiquette }}</td>
                    <td><span class="case-controle">{{ c.ok ? "✓" : "✗" }}</span></td>
                </tr>
            </tbody>
        </table>
    </section>
</template>
