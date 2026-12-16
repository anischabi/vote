<!-- Page « Organiser un vote » : formulaire, vérifications V1-V5, déploiement, publication de la liste. -->
<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { COUT_MAX, DEPOT_DEFAUT, RESEAU } from "@/config";
import { dateCourte, depuisChamp, versChamp } from "@/commun/format";
import { texteErreur } from "@/commun/erreurs";
import { fournirMessage } from "@/commun/message";
import BoiteMessage from "@/commun/BoiteMessage.vue";
import { heureBlockchain } from "@/modules/chaine/client";
import { choisirReseau } from "@/modules/portefeuille/metamask";
import { useCompte } from "@/modules/portefeuille/useCompte";
import { validerFormulaire } from "./validation";
import { creerVote } from "./creation";
import ChampsOptions from "./ChampsOptions.vue";

const message = fournirMessage();
const { compte } = useCompte();

const titre = ref("");
const debut = ref("");
const fin = ref("");
const options = ref<string[]>([]);
const adresses = ref("");
const depot = ref(DEPOT_DEFAUT);
const enCours = ref(false);

// Récapitulatif affiché à côté du formulaire, pour relire avant de signer (affichage seulement : la vérification
// complète V1 à V6 se fait au clic, dans validerFormulaire).
const recap = computed(() => ({
    titre: titre.value.trim() || "…",
    debut: debut.value ? dateCourte(depuisChamp(debut.value)) : "…",
    fin: fin.value ? dateCourte(depuisChamp(fin.value)) : "…",
    options: options.value.map((o) => o.trim()).filter(Boolean),
    adresses: adresses.value.split(/\s+/).filter(Boolean).length,
    depot: depot.value.trim() || "…"
}));

// Valeurs par défaut, à partir de l'heure de la blockchain (sur anvil, elle peut différer de la vraie heure).
onMounted(async () => {
    const maintenant = await heureBlockchain();
    debut.value = versChamp(maintenant + 30n * 60n); // dans 30 minutes
    fin.value = versChamp(maintenant + 90n * 60n); // 1 heure plus tard
    options.value = ["Oui", "Non"];
    // Sur anvil : Alice et Bob (comptes 1 et 2), pour tester vite.
    if (RESEAU.id === 31337) {
        titre.value = "Vote de test";
        adresses.value = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8\n0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
    }
});

async function creer(): Promise<void> {
    const organisateur = compte.value;
    if (!organisateur) return message.afficher("Connecter d'abord le portefeuille (en haut à droite).", "erreur");
    enCours.value = true;
    try {
        const formulaire = validerFormulaire({
            titre: titre.value,
            dateDebut: depuisChamp(debut.value),
            dateFin: depuisChamp(fin.value),
            options: options.value,
            texteAdresses: adresses.value,
            texteDepot: depot.value,
            coutMax: COUT_MAX,
            maintenant: await heureBlockchain()
        });
        await choisirReseau();
        const { vote } = await creerVote({ compte: organisateur, ...formulaire }, (texte) => message.afficher(texte));
        // Pas de lien à partager : le vote apparaît dans Voter et Résultats, et la page retrouve son paymaster.
        message.afficher("✅ Vote créé.", "succes", { texte: "Voir le vote →", vers: `/resultats/${vote}` });
    } catch (e) {
        console.error("Création du vote :", e);
        message.afficher(texteErreur(e), "erreur");
    } finally {
        enCours.value = false;
    }
}

// Les 4 transactions de la création, toutes payées par l'organisateur (frais de gas). Le dépôt envoie aussi son montant.
const transactions = computed(() => [
    { nom: "Déployer le vote", montant: "" },
    { nom: "Déployer le paymaster", montant: "" },
    { nom: `Déposer ${recap.value.depot} ETH`, montant: `${recap.value.depot} ETH` },
    { nom: "Publier la liste", montant: "" }
]);
</script>

<template>
    <h1>Organiser un vote</h1>
    <p class="sous-titre">🔒 Rien ne change après la création.</p>

    <form id="formulaire" @submit.prevent="creer">
        <div class="colonnes">
            <div class="carte">
                <label for="titre">Titre du vote</label>
                <input id="titre" v-model="titre" type="text" placeholder="Ex. Élection du comité 2027" required />

                <h2 class="section-formulaire"><span class="numero-section">1</span>Les dates</h2>
                <p class="aide">Les inscriptions ouvrent à la création et ferment au début du vote.</p>
                <div class="deux-colonnes">
                    <div>
                        <label for="debut">Début du vote</label>
                        <input id="debut" v-model="debut" type="datetime-local" required />
                    </div>
                    <div>
                        <label for="fin">Fin du vote</label>
                        <input id="fin" v-model="fin" type="datetime-local" required />
                    </div>
                </div>

                <h2 class="section-formulaire"><span class="numero-section n2">2</span>Les options</h2>
                <ChampsOptions v-model="options" />

                <h2 class="section-formulaire"><span class="numero-section n3">3</span>Les votants</h2>
                <label for="adresses">Adresses autorisées <span class="aide">(une par ligne)</span></label>
                <textarea id="adresses" v-model="adresses" spellcheck="false"></textarea>
                <p class="aide">Liste publique. Plus d'inscrits = vote mieux caché.</p>

                <h2 class="section-formulaire"><span class="numero-section n4">4</span>Le dépôt</h2>
                <label for="depot">Dépôt <span class="aide">(ETH)</span></label>
                <input id="depot" v-model="depot" type="text" inputmode="decimal" required />
                <p class="aide">Paie les inscriptions et les votes. Les votants ne paient rien. Le reste est remboursable.</p>
            </div>

            <aside class="colonne-droite">
                <div class="carte orange recap">
                    <div class="tete-fiche">
                        <h2>Récapitulatif</h2>
                        <span class="surtitre">À relire</span>
                    </div>
                    <div class="registre">
                        <div class="rangee">
                            <span class="etiquette">Titre</span><span class="valeur">{{ recap.titre }}</span>
                        </div>
                        <div class="rangee">
                            <span class="etiquette">Début</span><span class="valeur">{{ recap.debut }}</span>
                        </div>
                        <div class="rangee">
                            <span class="etiquette">Fin</span><span class="valeur">{{ recap.fin }}</span>
                        </div>
                        <div class="rangee">
                            <span class="etiquette">Options</span><span class="valeur">{{ recap.options.join(" · ") || "…" }}</span>
                        </div>
                        <div class="rangee">
                            <span class="etiquette">Adresses</span><span class="valeur">{{ recap.adresses }}</span>
                        </div>
                        <div class="rangee">
                            <span class="etiquette">Dépôt</span><span class="valeur">{{ recap.depot }} ETH</span>
                        </div>
                    </div>
                    <table id="transactions" class="tableau-cases">
                        <thead>
                            <tr><th>Transaction de l'organisateur</th><th>Coût</th></tr>
                        </thead>
                        <tbody>
                            <tr v-for="(t, n) in transactions" :key="t.nom">
                                <td>{{ n + 1 }}. {{ t.nom }}</td>
                                <td>{{ t.montant ? `${t.montant} + frais de gas` : "frais de gas" }}</td>
                            </tr>
                        </tbody>
                    </table>
                    <button id="creer" class="large" type="submit" :disabled="enCours">Créer le vote</button>
                </div>
            </aside>
        </div>
        <BoiteMessage />
    </form>
</template>
