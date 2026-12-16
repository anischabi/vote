// Le parcours complet du votant : inscriptions par signature, puis votes envoyés par ERC-4337.
// La page envoie une UserOperation au bundler (Alto), le paymaster du vote paie.
// Le vote ouvre à l'heure RÉELLE (Alto vérifie les dates du paymaster avec elle) : le test attend.
import { test, expect } from "@playwright/test";
import { texteASigner } from "../src/modules/anonymat/secret";
import { ouvrir, changerCompte, creerVoteErc4337, attendreHeureReelle, lirePaymaster, signatureAnvil, expediteurDernierVote, ALICE, BOB, HORS_LISTE, ALTO } from "./aides";

test("vote par ERC-4337 : identité par signature, envoyé par Alto, payé par le paymaster, aucune adresse du votant", async ({ page, browser }) => {
    test.setTimeout(180_000);
    // 60 s : le temps des deux inscriptions, elles aussi envoyées par ERC-4337 avant l'ouverture.
    const vote = await creerVoteErc4337([ALICE, BOB], 60);
    const lien = `/vote/${vote.adresse}?paymaster=${vote.paymaster}`;

    // Tout ce que les pages envoient (adresse et contenu), pour vérifier à la fin qu'aucune signature n'en fait partie.
    const envois: string[] = [];

    // La page Résultats du vote, ouverte dans un navigateur SANS portefeuille : renvoie le texte des résultats.
    const lecteurResultats = await (await browser.newContext()).newPage();
    async function resultats(adresse: string): Promise<string> {
        // goto vers la même adresse ne recharge pas la page (seul le # change) : on recharge pour relire la chaîne.
        await lecteurResultats.goto(`/#/resultats/${adresse}`);
        await lecteurResultats.reload();
        await expect(lecteurResultats.locator("#resultats")).toBeVisible();
        return (await lecteurResultats.locator("#resultats").textContent()) ?? "";
    }
    page.on("request", (r) => envois.push(r.url() + (r.postData() ?? "")));

    // 1. Inscriptions d'Alice et de Bob (avant l'ouverture), sur ce navigateur.
    await ouvrir(page, lien, ALICE);
    await page.locator("#inscrire").click();
    await expect(page.locator("#inscription")).toContainText("est inscrite", { timeout: 30_000 });
    await changerCompte(page, BOB);
    await page.locator("#inscrire").click();
    await expect(page.locator("#inscription")).toContainText("est inscrite", { timeout: 30_000 });
    expect(await resultats(vote.adresse)).toBeDefined();
    await expect(lecteurResultats.locator("#infos")).toContainText("Inscrits2");

    // 2. Ouverture du vote : on attend l'heure réelle, sans toucher à l'horloge d'anvil.
    await attendreHeureReelle(vote.debut);
    await page.locator("#rafraichir").click();
    await expect(page.locator("#frise .frise-noms .actuel")).toHaveText("Vote");

    // 3. Un AUTRE navigateur (rien en mémoire), connecté avec un compte non inscrit : aucun vote possible.
    const autre = await (await browser.newContext()).newPage();
    autre.on("request", (r) => envois.push(r.url() + (r.postData() ?? "")));
    await ouvrir(autre, lien, HORS_LISTE);
    await expect(autre.locator("#isoloir")).toContainText("pas dans la liste");
    await expect(autre.locator("#voter")).toHaveCount(0);

    // 4. Sur cet autre navigateur, Alice se connecte et vote Oui : sa signature redonne son identité.
    const depotAvant = (await lirePaymaster(vote.paymaster)).depot;
    await changerCompte(autre, ALICE);
    await autre.getByRole("radio", { name: "Oui" }).check();
    await autre.locator("#voter").click();
    await expect(autre.locator("#message")).toContainText("Vote enregistré", { timeout: 90_000 });
    // L'expéditeur de handleOps est Alto (compte 7), et c'est le dépôt du paymaster qui a payé.
    // Sur la chaîne, la transaction du vote a été envoyée par Alto (le bundler), pas par Alice.
    expect(await expediteurDernierVote(vote.adresse)).toBe(ALTO);
    await expect(resultats(vote.adresse)).resolves.toContain("Oui : 1");
    const depotApres = (await lirePaymaster(vote.paymaster)).depot;
    expect(depotApres).toBeLessThan(depotAvant);

    // 5. Bob vote Non sur le premier navigateur.
    await page.getByRole("radio", { name: "Non" }).check();
    await page.locator("#voter").click();
    await expect(page.locator("#message")).toContainText("Vote enregistré", { timeout: 90_000 });
    await expect(resultats(vote.adresse)).resolves.toContain("Non : 1");

    // 6. Alice essaie de revoter : refusé par la page après sa signature, rien n'est envoyé ni payé.
    const depotAvantDouble = (await lirePaymaster(vote.paymaster)).depot;
    // Après son vote, la page montre « A voté » : on recharge (nouvelle session), comme quelqu'un qui revient.
    await autre.reload();
    await changerCompte(autre, ALICE); // le faux MetaMask repart du compte du début (hors liste) au rechargement
    await autre.getByRole("radio", { name: "Non" }).check();
    await autre.locator("#voter").click();
    await expect(autre.locator("#message")).toContainText("Ce compte a déjà voté", { timeout: 60_000 });
    expect((await lirePaymaster(vote.paymaster)).depot).toBe(depotAvantDouble);
    const final = await resultats(vote.adresse);
    expect(final).toContain("Oui : 1");
    expect(final).toContain("Non : 1");

    // 7. Les signatures (donc les secrets) ne quittent jamais le navigateur : aucune requête ne les contient,
    //    et rien n'est gardé dans le navigateur.
    for (const compte of [ALICE, BOB]) {
        const signature = await signatureAnvil(compte, texteASigner(vote.adresse, 31337, "localhost:5173"));
        expect(envois.some((e) => e.toLowerCase().includes(signature.slice(2).toLowerCase()))).toBe(false);
    }
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    expect(await autre.evaluate(() => localStorage.length)).toBe(0);
});
