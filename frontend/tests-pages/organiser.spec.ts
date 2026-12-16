// Page « Organiser un vote » : création, et refus d'un formulaire invalide avant tout envoi.
import { test, expect } from "@playwright/test";
import { getAddress, parseEther, type Address } from "viem";
import { ouvrir, ORGANISATEUR, nbTransactions, lirePaymaster, viderTransactionsEnAttente } from "./aides";
import { trouverPaymaster } from "../src/modules/chaine/paymaster";

test.beforeEach(async ({ page }) => {
    await ouvrir(page, "/organiser", ORGANISATEUR);
    // Le formulaire est pré-rempli (dates, Oui/Non, Alice et Bob) une fois l'heure de la blockchain lue.
    await expect(page.locator(".option")).toHaveCount(2);
});

test("création : le vote et son paymaster sont déployés, le dépôt fait, la liste publiée, et « Voir le vote » ouvre ses résultats", async ({
    page
}) => {
    await page.locator("#creer").click();
    await expect(page.locator("#message")).toContainText("Vote créé", { timeout: 30_000 });

    // Le bouton mène aux résultats du vote. Son paymaster, retrouvé comme le fait la page (transaction suivante de
    // l'organisateur), appartient à ce vote et a 1 ETH en dépôt.
    const lien = (await page.locator("#message a").getAttribute("href")) ?? "";
    const [, vote] = lien.match(/resultats\/(0x[0-9a-fA-F]{40})/) ?? [];
    expect(vote, `lien sans vote : ${lien}`).toBeTruthy();
    const paymaster = trouverPaymaster(vote as Address, ORGANISATEUR, await nbTransactions(ORGANISATEUR));
    expect(paymaster).toBeTruthy();
    const infos = await lirePaymaster(paymaster!);
    expect(infos.vote).toBe(getAddress(vote as Address));
    expect(infos.depot).toBe(parseEther("1"));

    // La page Résultats du vote : inscription en cours, 2 adresses autorisées, et les 5 contrôles réussis.
    await page.locator("#message a").click();
    await expect(page.locator("#frise .frise-noms .actuel")).toHaveText("Inscription");
    await expect(page.locator("#infos")).toContainText("Autorisés2");
    await expect(page.locator("#controles tr.alerte")).toHaveCount(0);
    await expect(page.locator("#controles tr.ok")).toHaveCount(5);
});

test("MetaMask avec un ancien nonce (anvil redémarré) : la page réaligne anvil et le vote est quand même créé", async ({ page }) => {
    await page.evaluate(() => ((window as unknown as { __nonceEnAvance: number }).__nonceEnAvance = 7));
    const avant = await nbTransactions(ORGANISATEUR);
    await page.locator("#creer").click();
    await expect(page.locator("#message")).toContainText("Vote créé", { timeout: 60_000 });
    // Chaque transaction de MetaMask avait 7 d'avance : anvil a sauté ces numéros, rien n'est resté en attente.
    expect(await nbTransactions(ORGANISATEUR)).toBeGreaterThan(avant + 7);
    await viderTransactionsEnAttente();
});

test("V3 : une seule option est refusée par la page, sans rien envoyer", async ({ page }) => {
    const avant = await nbTransactions(ORGANISATEUR);
    await page.locator("#options button").first().click(); // enlève « Oui »
    await page.locator("#creer").click();
    await expect(page.locator("#message")).toContainText("V3. Il faut au moins 2 options");
    expect(await nbTransactions(ORGANISATEUR)).toBe(avant);
});
