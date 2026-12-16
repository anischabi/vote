// Message d'erreur lisible, quelle que soit son origine.
import { BaseError, ContractFunctionRevertedError } from "viem";

export function texteErreur(e: unknown): string {
    // Portefeuille : l'utilisateur a refusé (code 4001, ou un message qui le dit).
    const { code, message } = (e ?? {}) as { code?: number; message?: string };
    if (code === 4001 || /rejected|denied/i.test(message ?? "")) return "Refusé dans le portefeuille.";
    // Une fenêtre du portefeuille attend déjà une réponse (souvent cachée derrière le navigateur).
    // Le portefeuille refuse d'envoyer depuis un compte qu'il n'a pas autorisé pour ce site (ex. un autre compte
    // a été choisi dans MetaMask pendant que la page affichait encore l'ancien).
    if (code === 4100 || /not been authorized/i.test(message ?? ""))
        return "Ce compte n'est pas autorisé pour ce site dans le portefeuille. Choisissez-le dans le portefeuille, puis réessayez.";
    if (code === -32002) return "Une demande attend déjà dans le portefeuille. Ouvrez le portefeuille pour y répondre.";
    if (e instanceof BaseError) {
        // Le contrat a refusé : on donne le nom de son erreur (ex. PasDansLaListe, Semaphore__YouAreUsingTheSameNullifierTwice).
        const refus = e.walk((x) => x instanceof ContractFunctionRevertedError);
        if (refus instanceof ContractFunctionRevertedError && refus.data?.errorName) return `Refusé par le contrat (${refus.data.errorName}).`;
        // viem donne shortMessage, plus court que message.
        // Erreur d'un serveur (ex. le bundler) : sa raison est dans details, sinon on ne verrait que « RPC Request failed ».
        return e.details && !e.shortMessage.includes(e.details) ? `${e.shortMessage} (${e.details})` : e.shortMessage;
    }
    if (e instanceof Error) return e.message;
    // Le portefeuille renvoie parfois un simple objet { code, message } (pas une Error).
    if (message) return code === undefined ? message : `${message} (code ${code})`;
    return typeof e === "object" ? JSON.stringify(e) : String(e);
}
