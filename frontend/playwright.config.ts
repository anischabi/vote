// Tests des pages (dossier tests-pages/), avec un faux MetaMask.
// Avant : le backend lancé (npm run backend, à la racine du projet).
// Playwright démarre lui-même Vite (ou réutilise celui déjà lancé).
// Lancer depuis frontend/ : npm run test:pages
import { defineConfig } from "@playwright/test";

export default defineConfig({
    testDir: "tests-pages",
    // Un seul test à la fois : ils partagent la même blockchain (anvil) et le même bundler (Alto).
    workers: 1,
    // La preuve est fabriquée dans le navigateur : on laisse du temps.
    timeout: 120_000,
    use: {
        baseURL: "http://localhost:5173",
        browserName: "chromium",
        // Facultatif : un Chrome déjà installé (ex. CHROME=/usr/bin/google-chrome) au lieu de celui de Playwright.
        launchOptions: process.env.CHROME ? { executablePath: process.env.CHROME } : {}
    },
    webServer: { command: "npm run dev", url: "http://localhost:5173", reuseExistingServer: true }
});
