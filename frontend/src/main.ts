// Point d'entrée : crée l'application Vue, avec le routeur et le style commun.
import { createApp } from "vue";
import App from "./App.vue";
import { routeur } from "./routeur";
import "@picocss/pico/css/pico.indigo.min.css";
// Police rétro IBM Plex Mono, installée dans le projet (npm) : servie par notre site, jamais téléchargée ailleurs.
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/700.css";
import "./commun/style.css";

createApp(App).use(routeur).mount("#app");
