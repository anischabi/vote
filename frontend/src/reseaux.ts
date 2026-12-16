// Les réglages de chaque réseau. Le mode de Vite choisit lequel (voir config.ts) :
//   npm run dev          -> anvil (développement, tests)
//   npm run dev:sepolia  -> sepolia (réseau de test public)
import type { Address, Chain } from "viem";
import { foundry, sepolia } from "viem/chains";

export interface ReglagesReseau {
    reseau: Chain;
    // Serveur RPC pour LIRE la chaîne (soldes, contrats, événements). Les envois passent par le portefeuille.
    rpc: string;
    nom: string; // affiché dans la barre du haut
    icone: "anvil" | "ethereum";
    semaphore: Address;
    entryPoint: Address;
    fabrique: Address;
    bundler: string;
    // Premier bloc où chercher les votes et leurs événements (les RPC publics limitent la plage de blocs lue d'un coup).
    blocDepart: bigint;
    // Dépôt proposé dans la page Organiser, en ETH.
    depotDefaut: string;
    // Attente du reçu d'une UserOperation chez le bundler (en ms) : attendre d'abord, puis demander à intervalle,
    // jusqu'au maximum. Chaque demande à Pimlico coûte des crédits : sur Sepolia (un bloc toutes les ~12 s),
    // on ne demande pas avant 10 s.
    attenteRecu: { premiere: number; intervalle: number; maximum: number };
    // Plafond des frais d'une inscription ou d'un vote (en ETH), écrit dans le paymaster à sa création.
    // Le dépôt doit être au moins égal.
    coutMax: string;
    // preVerificationGas des UserOperations. Sepolia applique EIP-8037 (réserve de gas pour l'état créé) :
    // Pimlico a exigé 328 488 puis 733 064 pour deux inscriptions : le minimum varie, d'où 1 000 000 au départ,
    // et un 2e essai automatique avec le minimum donné par le bundler (erc4337.ts).
    preVerificationGas: bigint;
    // Demander au bundler d'estimer les limites de gas de chaque UserOperation (+ 30 %). Sur Sepolia, la création
    // du compte coûte plus cher et varie (EIP-8037) : des limites fixes ont donné « AA13 initCode failed or OOG ».
    // Sur anvil, Alto estime avec des limites de plusieurs millions de gas : on garde les limites fixes.
    estimerGas: boolean;
}

export function reglagesReseau(mode: string, clePimlico?: string): ReglagesReseau {
    if (mode !== "sepolia") {
        // Anvil : déployés par backend/script/ (les mêmes adresses à chaque anvil neuf).
        return {
            reseau: foundry, // Chain ID 31337
            rpc: "http://127.0.0.1:8545",
            nom: "Anvil",
            icone: "anvil",
            semaphore: "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0",
            entryPoint: "0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9",
            fabrique: "0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9",
            bundler: "http://127.0.0.1:4337", // Alto, lancé par le backend
            blocDepart: 0n,
            depotDefaut: "1",
            attenteRecu: { premiere: 0, intervalle: 500, maximum: 30_000 }, // blocs instantanés
            coutMax: "0.01",
            preVerificationGas: 100_000n,
            estimerGas: false
        };
    }
    // Sepolia : contrats déjà déployés par leurs auteurs (vérifiés avec cast code).
    if (!clePimlico) {
        throw new Error("Clé Pimlico absente. Mettre VITE_PIMLICO_CLE=pim_… dans frontend/.env.sepolia.local.");
    }
    return {
        reseau: sepolia, // Chain ID 11155111
        // publicnode : lit les événements sur 50 000 blocs d'un coup (~7 jours de Sepolia). Le serveur par défaut
        // de viem (thirdweb) s'arrête à 1 000 blocs : la liste des votes échouerait.
        rpc: "https://ethereum-sepolia-rpc.publicnode.com",
        nom: "Sepolia",
        icone: "ethereum",
        semaphore: "0xC10E5102A2Cc077BE3B9740Fc0Ad7e27Ff8E0245", // Semaphore 4 (@semaphore-protocol/utils)
        entryPoint: "0x0000000071727De22E5E9d8BAf0edAc6f37da032", // EntryPoint 0.7 officiel
        fabrique: "0x91E60e0613810449d098b0b5Ec8b51A0FE8c8985", // SimpleAccountFactory 0.7
        bundler: `https://api.pimlico.io/v2/sepolia/rpc?apikey=${clePimlico}`,
        // Bloc où la plateforme commence sur Sepolia (2026-11-30) : aucun de nos votes n'est plus ancien.
        blocDepart: 12_245_000n,
        // Au moins coutMax. Aux prix de Sepolia (~0,0001 gwei chez Pimlico), paie des milliers d'inscriptions et de votes.
        depotDefaut: "0.002",
        attenteRecu: { premiere: 10_000, intervalle: 2_000, maximum: 120_000 },
        // Au pire ~1,7 M gas par opération × ~0,0001 gwei = 0,0000002 ETH : 0,001 laisse une marge énorme.
        coutMax: "0.001",
        preVerificationGas: 1_000_000n,
        estimerGas: true
    };
}
