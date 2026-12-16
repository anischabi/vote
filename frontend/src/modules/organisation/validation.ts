// Module « organisation » : vérification du formulaire (V1 à V6), avant tout envoi.
// Sans Vue ni MetaMask : testé par les tests Node (frontend/tests/services.test.ts).
import { getAddress, isAddress, parseEther, type Address } from "viem";

export interface EntreeFormulaire {
    titre: string;
    // Secondes Unix.
    dateDebut: bigint;
    dateFin: bigint;
    maintenant: bigint;
    options: string[];
    // Une adresse par ligne.
    texteAdresses: string;
    // Dépôt pour payer les votes, en ETH (texte du champ). Doit couvrir au moins un vote au pire cas (coutMax, en wei).
    texteDepot: string;
    coutMax: bigint;
}

export interface Formulaire {
    titre: string;
    dateDebut: bigint;
    dateFin: bigint;
    options: string[];
    adresses: Address[];
    // En wei.
    depot: bigint;
}

// Renvoie le formulaire nettoyé, ou lance une erreur qui cite la règle.
export function validerFormulaire({ titre, dateDebut, dateFin, options, texteAdresses, maintenant, texteDepot, coutMax }: EntreeFormulaire): Formulaire {
    const titrePropre = titre.trim();
    if (!titrePropre) throw new Error("V6. Le vote doit avoir un titre.");
    if (dateFin <= dateDebut) throw new Error("V1. La fin doit être après le début.");
    if (dateDebut <= maintenant) throw new Error("V2. Le début doit être plus tard. Il faut laisser le temps de s'inscrire.");

    const optionsPropres = options.map((o) => o.trim()).filter((o) => o);
    if (optionsPropres.length < 2) throw new Error("V3. Il faut au moins 2 options.");

    const lignes = texteAdresses
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l);
    if (lignes.length === 0) throw new Error("V4. Il faut au moins une adresse.");
    const invalide = lignes.find((l) => !isAddress(l, { strict: false }));
    if (invalide) throw new Error(`Cette adresse est invalide. ${invalide}`);
    // getAddress : même écriture pour toutes (majuscules/minuscules), pour repérer les doublons.
    const adresses = lignes.map((l) => getAddress(l));
    const doublon = adresses.find((a, i) => adresses.indexOf(a) !== i);
    if (doublon) throw new Error(`V5. Cette adresse est en double. ${doublon}`);

    // Dépôt : sous le coût max d'un vote, EntryPoint refuserait même le premier vote (erreur AA31).
    let depot: bigint;
    try {
        depot = parseEther(texteDepot.trim().replace(",", "."));
    } catch {
        throw new Error(`Ce dépôt est invalide. ${texteDepot}`);
    }
    if (depot < coutMax) throw new Error("Le dépôt est trop petit. Il doit payer au moins un vote.");

    return { titre: titrePropre, dateDebut, dateFin, options: optionsPropres, adresses, depot };
}
