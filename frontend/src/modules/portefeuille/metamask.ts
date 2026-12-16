// Module « portefeuille » : tout ce qui parle au portefeuille (connexion, réseau, changement de compte).
// Tout portefeuille (MetaMask, Rabby, Coinbase Wallet…) donne à la page l'objet window.ethereum (standard EIP-1193).
import {
    createWalletClient,
    custom,
    getAddress,
    type Account,
    type Address,
    type Chain,
    type CustomTransport,
    type EIP1193Provider,
    type WalletClient
} from "viem";
import { RESEAU } from "@/config";

function fournisseur(): EIP1193Provider {
    if (!window.ethereum) throw new Error("Aucun portefeuille trouvé. Installer un portefeuille (ex. MetaMask).");
    return window.ethereum;
}

// Ouvre la sélection des comptes de MetaMask, puis sélectionne le bon réseau. Renvoie le compte actif.
export async function connecter(): Promise<Address> {
    const ethereum = fournisseur();
    // Sans cette demande, MetaMask redonne en silence le compte déjà autorisé, sans fenêtre de choix.
    await ethereum.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] });
    const [adresse] = await ethereum.request({ method: "eth_requestAccounts" });
    if (!adresse) throw new Error("Le portefeuille n'a donné aucun compte.");
    await choisirReseau();
    return getAddress(adresse);
}

// Compte déjà autorisé par une visite précédente, sans rien demander (null sinon).
export async function compteDejaConnecte(): Promise<Address | null> {
    if (!window.ethereum) return null;
    const [adresse] = await window.ethereum.request({ method: "eth_accounts" });
    return adresse ? getAddress(adresse) : null;
}

// Sélectionne RESEAU dans MetaMask. S'il est inconnu (erreur 4902), on l'ajoute.
export async function choisirReseau(): Promise<void> {
    const ethereum = fournisseur();
    const chainId = `0x${RESEAU.id.toString(16)}`;
    try {
        await ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
    } catch (e) {
        const erreur = e as { code?: number; data?: { originalError?: { code?: number } } };
        if ((erreur.code ?? erreur.data?.originalError?.code) !== 4902) throw e;
        await ethereum.request({
            method: "wallet_addEthereumChain",
            params: [{ chainId, chainName: RESEAU.name, nativeCurrency: RESEAU.nativeCurrency, rpcUrls: [...RESEAU.rpcUrls.default.http] }]
        });
    }
}

// Pour envoyer des transactions avec un compte de MetaMask : MetaMask signe, après confirmation.
export function portefeuille(adresse: Address): WalletClient<CustomTransport, Chain, Account> {
    return createWalletClient({ account: adresse, chain: RESEAU, transport: custom(fournisseur()) });
}

// Appelle fn(nouvelleAdresse ou null) quand l'utilisateur change de compte dans MetaMask.
export function quandCompteChange(fn: (adresse: Address | null) => void): void {
    window.ethereum?.on("accountsChanged", (comptes) => fn(comptes[0] ? getAddress(comptes[0]) : null));
}
