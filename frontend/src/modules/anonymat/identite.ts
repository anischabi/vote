// Module « anonymat » : l'identité Semaphore (secret -> empreinte) et la preuve de vote.
// Tout est calculé dans le navigateur : seuls l'empreinte (à l'inscription) et la preuve (au vote) en sortent.
// Le secret n'est jamais gardé : il est recalculé à partir d'une signature du votant (secret.ts).
import { Group, generateProof, type Identity, type SemaphoreProof } from "@semaphore-protocol/core";
import type { Address } from "viem";
import { ARTEFACTS_ZK, RESEAU } from "@/config";
import { portefeuille } from "@/modules/portefeuille/metamask";
import { identiteDepuisSignature, texteASigner } from "./secret";

// Demande au votant de signer le texte de ce vote dans MetaMask (une fenêtre « Signer », gratuite, aucune
// transaction), et renvoie son identité Semaphore. La signature ne quitte pas cette fonction.
export async function signerIdentite(compte: Address, vote: Address): Promise<Identity> {
    const signature = await portefeuille(compte).signMessage({ message: texteASigner(vote, RESEAU.id, location.host) });
    return identiteDepuisSignature(signature);
}

// Fichiers du circuit : servis par l'application si ARTEFACTS_ZK est réglé (voir config.ts),
// sinon Semaphore les télécharge lui-même.
function artefacts(profondeur: number): { wasm: string; zkey: string } | undefined {
    if (!ARTEFACTS_ZK) return undefined;
    return { wasm: `${ARTEFACTS_ZK}/semaphore-${profondeur}.wasm`, zkey: `${ARTEFACTS_ZK}/semaphore-${profondeur}.zkey` };
}

// La preuve : « un membre du groupe vote `option` », sans dire lequel.
// empreintes : celles du groupe, dans l'ordre des inscriptions. racineSemaphore : celle gardée par Semaphore.
// scope : le numéro du groupe (R6), pour que la preuve ne serve qu'à CE vote.
export async function fabriquerPreuve({
    identite,
    empreintes,
    racineSemaphore,
    option,
    scope
}: {
    identite: Identity;
    empreintes: bigint[];
    racineSemaphore: bigint;
    option: bigint;
    scope: bigint;
}): Promise<SemaphoreProof> {
    // Le groupe, reconstruit à partir des inscriptions, doit être celui de Semaphore.
    const groupe = new Group(empreintes);
    if (groupe.root !== racineSemaphore) throw new Error("Le groupe reconstruit ne correspond pas à celui de Semaphore.");
    const position = groupe.indexOf(identite.commitment);
    if (position < 0) throw new Error("Cette identité n'est pas dans le groupe.");
    const profondeur = groupe.generateMerkleProof(position).siblings.length || 1;
    return generateProof(identite, groupe, option, scope, undefined, artefacts(profondeur));
}
