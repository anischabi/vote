// Page des votants, inscription : compte hors liste (I2), et inscription gratuite par signature
// (envoyée par ERC-4337, payée par le paymaster, rien gardé dans le navigateur).
import { test, expect } from "@playwright/test";
import { ouvrir, creerVote, creerVoteErc4337, lirePaymaster, nbTransactions, ALICE, BOB, HORS_LISTE } from "./aides";

test("I2 : un compte hors de la liste n'a pas de bouton d'inscription", async ({ page }) => {
    const vote = await creerVote([ALICE, BOB]);
    await ouvrir(page, `/vote/${vote.adresse}`, HORS_LISTE);
    await expect(page.locator("#isoloir")).toContainText("pas dans la liste");
    await expect(page.locator("#inscrire")).toHaveCount(0);
});

test("inscription gratuite : deux signatures, envoyée par ERC-4337, payée par le paymaster, rien gardé dans le navigateur", async ({ page }) => {
    test.setTimeout(60_000);
    // Le vote ouvre dans 10 minutes : on reste dans la période d'inscription (Alto vérifie les dates à l'heure réelle).
    const vote = await creerVoteErc4337([ALICE, BOB], 600);
    const transactionsAlice = await nbTransactions(ALICE);
    const depotAvant = (await lirePaymaster(vote.paymaster)).depot;

    await ouvrir(page, `/vote/${vote.adresse}?paymaster=${vote.paymaster}`, ALICE);
    await page.locator("#inscrire").click();
    await expect(page.locator("#message")).toContainText("Inscription enregistrée", { timeout: 30_000 });
    await expect(page.locator("#inscription")).toContainText("est inscrite");
    await expect(page.locator("#inscription")).toContainText("est inscrit");

    // Alice n'a envoyé aucune transaction (elle a seulement signé), le dépôt du paymaster a payé.
    expect(await nbTransactions(ALICE)).toBe(transactionsAlice);
    expect((await lirePaymaster(vote.paymaster)).depot).toBeLessThan(depotAvant);
    // Aucun secret stocké : le navigateur ne garde rien (ni localStorage, ni sessionStorage).
    const stockage = await page.evaluate(() => localStorage.length + sessionStorage.length);
    expect(stockage).toBe(0);
});

test("inscription : paymaster retrouvé sans le lien, ou introuvable (vote créé sans paymaster)", async ({ page }) => {
    test.setTimeout(60_000);
    // Vote avec paymaster, ouvert SANS ?paymaster= : la page le retrouve (déployé juste après le vote) et l'inscription marche.
    const vote = await creerVoteErc4337([ALICE, BOB], 600);
    await ouvrir(page, `/vote/${vote.adresse}`, ALICE);
    await page.locator("#inscrire").click();
    await expect(page.locator("#message")).toContainText("Inscription enregistrée", { timeout: 30_000 });

    // Vote créé sans paymaster : rien à retrouver, le bouton reste désactivé.
    const sansPaymaster = await creerVote([ALICE, BOB]);
    await ouvrir(page, `/vote/${sansPaymaster.adresse}`, ALICE);
    await expect(page.locator("#inscription")).toContainText("paymaster de ce vote est introuvable");
    await expect(page.locator("#inscrire")).toBeDisabled();
});
