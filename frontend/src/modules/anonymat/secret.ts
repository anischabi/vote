// Module « anonymat » : le secret Semaphore tiré d'une signature du votant (rien n'est gardé dans le navigateur).
// Sans Vue ni réseau : testé par les tests Node (frontend/tests/services.test.ts).
//
// Le votant signe un texte avec son compte (portefeuille, ex. MetaMask). secret = keccak256(signature).
// Même compte + même texte => même signature => même secret => même empreinte. Le votant retrouve donc son
// secret à chaque vote, sur n'importe quel navigateur, et personne ne peut le faire à sa place sans sa clé privée.
//
// Le texte est FIGÉ : un seul caractère différent donnerait un autre secret, et les inscriptions déjà faites
// ne serviraient plus. Il contient :
//  - l'adresse du vote et le numéro de la chaîne : un secret différent pour chaque vote ;
//  - l'adresse du site : le votant la compare au site affiché par le portefeuille, pour repérer un faux site qui lui
//    demanderait la même signature (le texte n'est pas secret : n'importe qui peut le reconstruire).
import { Identity } from "@semaphore-protocol/core";
import { getAddress, keccak256, type Address, type Hex } from "viem";

export function texteASigner(vote: Address, chaine: number, site: string): string {
    return (
        `Vote anonyme : identité secrète pour le vote ${getAddress(vote)} sur la chaîne ${chaine}.\n` +
        `Ne signer que si le portefeuille indique le site ${site}.`
    );
}

// L'identité Semaphore (secret, empreinte) qui correspond à la signature.
export function identiteDepuisSignature(signature: Hex): Identity {
    return new Identity(keccak256(signature));
}
