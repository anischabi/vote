// Faux MetaMask pour les tests : un window.ethereum (EIP-1193) injecté dans la page, sans fenêtre.
// - « quels comptes ? » : il répond avec le compte choisi par le test.
// - le reste (transactions, lectures) : il le transmet à anvil, qui signe avec ses propres comptes.
// La page ne voit pas la différence : le test porte sur le code du projet, pas sur MetaMask.
import type { Page } from "@playwright/test";

type Abonne = (comptes: string[]) => void;

// Ce que le faux MetaMask ajoute à `window` dans la page.
interface FenetreDeTest {
    ethereum: unknown;
    __changerCompte(adresse: string): void;
    // Pour un test : MetaMask « se souvient d'une ancienne chaîne » et envoie un nonce trop grand de cette valeur.
    __nonceEnAvance?: number;
}

// À appeler avant page.goto(). compte : l'adresse « connectée » au départ.
export async function installerFauxMetaMask(page: Page, compte: string): Promise<void> {
    // Cette fonction est copiée dans la page et exécutée là-bas (elle ne voit rien de ce fichier).
    await page.addInitScript((compteDepart: string) => {
        let comptes = [compteDepart];
        const abonnes: Record<string, Abonne[]> = {};

        // Transmet une requête à anvil (JSON-RPC), et renvoie l'erreur comme le ferait MetaMask.
        async function anvil(method: string, params: unknown[]): Promise<unknown> {
            const reponse = await fetch("http://127.0.0.1:8545", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })
            });
            const { result, error } = (await reponse.json()) as { result?: unknown; error?: { message: string; code: number; data?: unknown } };
            if (error) throw Object.assign(new Error(error.message), { code: error.code, data: error.data });
            return result;
        }

        const fenetre = window as unknown as FenetreDeTest;
        fenetre.ethereum = {
            isMetaMask: true,
            async request({ method, params = [] }: { method: string; params?: unknown[] }) {
                switch (method) {
                    case "eth_requestAccounts":
                    case "eth_accounts":
                        return comptes;
                    case "wallet_requestPermissions":
                        return [{ parentCapability: "eth_accounts" }];
                    case "wallet_switchEthereumChain":
                    case "wallet_addEthereumChain":
                        return null; // toujours sur anvil
                    case "eth_sendTransaction": {
                        const enAvance = fenetre.__nonceEnAvance ?? 0;
                        if (enAvance === 0) return anvil(method, params); // anvil signe
                        // Comme MetaMask après un redémarrage d'anvil : un nonce plus grand que celui attendu.
                        const tx = params[0] as { from: string; nonce?: string };
                        const attendu = Number(await anvil("eth_getTransactionCount", [tx.from, "latest"]));
                        return anvil(method, [{ ...tx, nonce: `0x${(attendu + enAvance).toString(16)}` }]);
                    }
                    default:
                        return anvil(method, params); // ex. eth_sendTransaction : anvil signe
                }
            },
            on(evenement: string, fn: Abonne) {
                (abonnes[evenement] ??= []).push(fn);
            },
            removeListener(evenement: string, fn: Abonne) {
                abonnes[evenement] = (abonnes[evenement] ?? []).filter((f) => f !== fn);
            }
        };

        // Pour le test : « changer de compte dans MetaMask ».
        fenetre.__changerCompte = (adresse: string) => {
            comptes = [adresse];
            (abonnes.accountsChanged ?? []).forEach((fn) => fn(comptes));
        };
    }, compte);
}

export async function changerCompte(page: Page, adresse: string): Promise<void> {
    await page.evaluate((a) => (window as unknown as FenetreDeTest).__changerCompte(a), adresse);
}
