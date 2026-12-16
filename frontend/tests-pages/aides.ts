// Aides communes aux tests des pages.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { installerFauxMetaMask } from "./faux-metamask";

export { changerCompte } from "./faux-metamask";
export * from "./anvil";

// Fichiers du circuit Semaphore : si ARTEFACTS_ZK est un dossier (ex. une copie de @zk-kit/semaphore-artifacts),
// ils sont servis depuis ce dossier au lieu de snark-artifacts.pse.dev (machine sans accès à ce site).
async function servirArtefacts(page: Page): Promise<void> {
    const dossier = process.env.ARTEFACTS_ZK;
    if (!dossier) return;
    await page.route("https://snark-artifacts.pse.dev/**", async (route) => {
        const nom = new URL(route.request().url()).pathname.split("/").pop() ?? "";
        await route.fulfill({ body: await readFile(join(dossier, nom)), headers: { "Access-Control-Allow-Origin": "*" } });
    });
}

// Ouvre une page de l'application avec le faux MetaMask connecté sur `compte`.
export async function ouvrir(page: Page, chemin: string, compte: string): Promise<void> {
    await installerFauxMetaMask(page, compte);
    await servirArtefacts(page);
    await page.goto(`/#${chemin}`);
}
