// Les pages de l'application. Le « # » dans l'adresse (#/vote/0x…) permet de l'héberger
// sur n'importe quel serveur de fichiers statiques, sans réglage.
// Les pages Organiser et Vote sont chargées seulement quand on les ouvre (fichiers plus petits).
import { createRouter, createWebHashHistory } from "vue-router";
import PageAccueil from "./modules/accueil/PageAccueil.vue";

export const routeur = createRouter({
    history: createWebHashHistory(),
    routes: [
        { path: "/", name: "accueil", component: PageAccueil },
        { path: "/organiser", name: "organiser", component: () => import("./modules/organisation/PageOrganiser.vue") },
        { path: "/vote/:adresse", name: "vote", component: () => import("./modules/vote/PageVote.vue"), props: true },
        { path: "/voter", name: "voter", component: () => import("./modules/resultats/PageVoter.vue") },
        { path: "/resultats", name: "resultats", component: () => import("./modules/resultats/PageResultats.vue") },
        {
            path: "/resultats/:adresse",
            name: "resultats-vote",
            component: () => import("./modules/resultats/PageResultatsVote.vue"),
            props: true
        },
        { path: "/:pathMatch(.*)*", redirect: "/" }
    ]
});
