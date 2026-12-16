// Module « chaîne » : retrouver le paymaster d'un vote, sans lien ni nouveau contrat. Sans dépendance (testé par les tests Node).
// L'adresse d'un contrat est calculée à partir de l'adresse qui le déploie et du numéro de sa transaction (nonce).
// La page Organiser déploie le vote, puis son paymaster JUSTE APRÈS, depuis le même compte :
// le paymaster est donc le contrat créé avec le numéro suivant celui du vote.
// La page vérifie ensuite que ce paymaster appartient bien au vote (paymaster.VOTE() == vote).
import { getContractAddress, type Address } from "viem";

// `nbTransactions` : nombre de transactions de l'organisateur. Le vote a forcément un numéro plus petit.
export function trouverPaymaster(vote: Address, organisateur: Address, nbTransactions: number): Address | null {
    for (let nonce = 0; nonce < nbTransactions; nonce++) {
        if (getContractAddress({ from: organisateur, nonce: BigInt(nonce) }).toLowerCase() === vote.toLowerCase()) {
            return getContractAddress({ from: organisateur, nonce: BigInt(nonce + 1) });
        }
    }
    return null; // le vote n'a pas été déployé directement par son organisateur
}
