// Types globaux de l'application.
/// <reference types="vite/client" />
import type { EIP1193Provider } from "viem";

declare global {
    interface Window {
        // MetaMask (ou tout portefeuille EIP-1193) ; absent si aucun portefeuille n'est installé.
        ethereum?: EIP1193Provider;
    }
}

export {};
