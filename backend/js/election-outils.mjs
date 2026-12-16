// Outils sans réseau de l'élection simulée (testés par js/election-simulee.test.mjs).
import { getAddress, getContractAddress } from "viem";

// Le texte que le votant signe pour obtenir son secret Semaphore. Même forme que la page
// (frontend/src/modules/anonymat/secret.ts), avec le site « election-simulee » : les votants du script
// sont des comptes neufs, qui ne passent jamais par la page.
export const SITE = "election-simulee";
export function texteASigner(vote, chaine) {
    return (
        `Vote anonyme : identité secrète pour le vote ${getAddress(vote)} sur la chaîne ${chaine}.\n` +
        `Ne signer que si le portefeuille indique le site ${SITE}.`
    );
}

// Le paymaster d'un vote : le contrat créé par l'organisateur juste après le vote (nonce suivant).
// Même règle que la page (frontend/src/modules/chaine/paymaster.ts).
export function trouverPaymaster(vote, organisateur, nbTransactions) {
    for (let nonce = 0; nonce < nbTransactions; nonce++) {
        if (getContractAddress({ from: organisateur, nonce: BigInt(nonce) }).toLowerCase() === vote.toLowerCase()) {
            return getContractAddress({ from: organisateur, nonce: BigInt(nonce + 1) });
        }
    }
    return null;
}

// Le minimum de preVerificationGas donné par le bundler quand il refuse (« required: N »), sinon null.
export function minimumDemande(message) {
    const m = /preVerificationGas[^]*?required: (\d+)/.exec(String(message));
    return m ? BigInt(m[1]) : null;
}

// Moyenne, minimum et maximum d'une liste de nombres (null si vide).
export function statistiques(valeurs) {
    if (valeurs.length === 0) return null;
    const somme = valeurs.reduce((a, b) => a + b, 0);
    return { nombre: valeurs.length, moyenne: somme / valeurs.length, min: Math.min(...valeurs), max: Math.max(...valeurs) };
}

// Fait `fn(element, index)` pour chaque élément, au plus `limite` à la fois (les autres attendent leur tour).
export async function enParallele(elements, limite, fn) {
    let suivant = 0;
    const travailleur = async () => {
        while (suivant < elements.length) {
            const i = suivant++;
            await fn(elements[i], i);
        }
    };
    await Promise.all(Array.from({ length: Math.min(limite, elements.length) }, travailleur));
}

// Refus « temporaire » du bundler (trop d'opérations en attente pour un paymaster sans garantie, limite de
// demandes…) : on peut réessayer un peu plus tard.
export function refusTemporaire(message) {
    return /unstaked|mempool|too many|rate.?limit|429|throttl|already known|replacement|underpriced|gas price|maxPriorityFeePerGas|maxFeePerGas/i.test(String(message));
}

// Remplace les codes d'erreur des contrats (sélecteurs) par leur nom, ex. 0x8e75ec9e -> CoutTropEleve.
const ERREURS = { "0x8e75ec9e": "CoutTropEleve", "0xa1f8f779": "AppelNonPaye", "0xe5d9e20a": "MauvaiseFabrique" };
export function nommerErreur(message) {
    return String(message).replace(/0x[0-9a-f]{8}\b/gi, (code) => (ERREURS[code.toLowerCase()] ? `${code} (${ERREURS[code.toLowerCase()]})` : code));
}

// Prix maximum du gas qu'on accepte de payer (en wei par gas) : le dépôt du paymaster doit pouvoir couvrir TOUTES
// les opérations restantes, avec une marge (par défaut 3 fois). Au-dessus de ce prix, le script attend au lieu
// d'envoyer. Le prix du marché n'est jamais modifié : si le marché est trop cher pour le budget, on attend.
export function plafondPrix({ depot, restantes, gasParOperation = 1_600_000n, marge = 3n }) {
    return BigInt(depot) / (BigInt(Math.max(1, restantes)) * gasParOperation * marge);
}

// S'arrête après `max` échecs d'affilée (un succès remet le compteur à zéro). Évite d'enchaîner des centaines
// de refus (et de gaspiller des crédits Pimlico) quand quelque chose ne va pas.
export function creerDisjoncteur(max = 5) {
    let echecs = 0;
    return {
        succes: () => { echecs = 0; },
        echec: () => { echecs++; },
        get ouvert() { return echecs >= max; },
    };
}
