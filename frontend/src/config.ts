// LE réglage du frontend : sur quel réseau travailler.
// Le mode de Vite choisit le réseau (réglages dans reseaux.ts) :
//   npm run dev          -> anvil (développement, tests)
//   npm run dev:sepolia  -> sepolia (réseau de test public, clé Pimlico dans .env.sepolia.local, lu seulement dans ce mode)
import { parseEther, type Address, type Chain } from "viem";
import { reglagesReseau } from "./reseaux";

const reglages = reglagesReseau(import.meta.env.MODE, import.meta.env.VITE_PIMLICO_CLE);

export const RESEAU: Chain = reglages.reseau;
// Serveur RPC de lecture (voir reseaux.ts).
export const RPC: string = reglages.rpc;
// Nom et icône affichés dans la barre du haut.
export const NOM_RESEAU: string = reglages.nom;
export const ICONE_RESEAU = reglages.icone;
// Adresse de Semaphore sur ce réseau.
export const SEMAPHORE: Address = reglages.semaphore;
// ERC-4337 : contrats communs à tous les votes, et le bundler qui envoie les votes.
export const ENTRYPOINT: Address = reglages.entryPoint;
export const FABRIQUE: Address = reglages.fabrique;
export const BUNDLER: string = reglages.bundler;
// Premier bloc lu pour trouver les votes et leurs événements.
export const BLOC_DEPART: bigint = reglages.blocDepart;
// Attente du reçu d'une UserOperation chez le bundler (voir reseaux.ts).
export const ATTENTE_RECU = reglages.attenteRecu;

// Le paymaster de chaque vote (VotePaymaster.sol) paie une UserOperation seulement si ses frais max
// (limites de gas × prix max) sont au plus COUT_MAX. Le même plafond que les tests de backend/.
export const COUT_MAX: bigint = parseEther(reglages.coutMax); // 0,01 ETH sur anvil, 0,001 ETH sur Sepolia
// preVerificationGas des UserOperations (voir reseaux.ts : EIP-8037 sur Sepolia).
export const PRE_VERIFICATION_GAS: bigint = reglages.preVerificationGas;
// Estimer les limites de gas des UserOperations auprès du bundler (Sepolia) ou garder les limites fixes (anvil).
export const ESTIMER_GAS: boolean = reglages.estimerGas;
// Dépôt proposé dans le formulaire « Organiser », en ETH (1 ETH sur anvil, 0,002 ETH sur Sepolia).
export const DEPOT_DEFAUT: string = reglages.depotDefaut;

// Fichiers du circuit Semaphore (.wasm, .zkey). null = téléchargés depuis le site de Semaphore
// (snark-artifacts.pse.dev), qui voit alors l'adresse IP de chaque votant au moment du vote.
// Pour les servir soi-même : copier node_modules/@zk-kit/semaphore-artifacts dans
// frontend/public/zk/ et mettre "./zk".
export const ARTEFACTS_ZK: string | null = null;
