// Configuration de Vite : le serveur des pages.
// Lancer depuis frontend/ : npm start (ou depuis la racine : npm run frontend)
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

const ici = (chemin: string): string => fileURLToPath(new URL(chemin, import.meta.url));

// Les pages lisent l'ABI des contrats, produite par forge build dans backend/out/.
const abi = ici("../backend/out/VoteAnonyme.sol/VoteAnonyme.json");
if (!existsSync(abi)) {
    throw new Error("ABI absente (backend/out/). Lancer d'abord le backend, à la racine du projet : npm run backend (ou pnpm backend).");
}

export default defineConfig({
    root: ici("."),
    // Chemins relatifs dans la version construite : elle marche dans n'importe quel dossier.
    base: "./",
    plugins: [vue()],
    resolve: {
        alias: {
            // @/… = frontend/src/…
            "@": ici("./src"),
            // @out/… = backend/out/… (ABI et code compilé produits par forge build)
            "@out": ici("../backend/out")
        }
    },
    server: {
        port: 5173,
        strictPort: true,
        // Autorise la lecture de backend/out/ (hors de frontend/).
        fs: { allow: [ici("..")] }
    },
    build: { outDir: ici("./dist"), emptyOutDir: true }
});
