// Module « vote » : tout ce que la chaîne dit d'un vote, relu à chaque appel.
import { getAddress, type Address, type Hex } from "viem";
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { heureBlockchain, lecteur } from "@/modules/chaine/client";
import { contratExiste, evenementsVote, lireVote } from "@/modules/chaine/contrats";
import { phaseDuVote } from "./phase";
import type { EtatVote } from "./types";

export async function chargerEtat(vote: Address): Promise<EtatVote> {
    if (!(await contratExiste(vote))) throw new Error("Aucun contrat à cette adresse sur ce réseau.");

    const [titre, debut, fin, groupe, racine, resultats, nbOptions] = await Promise.all([
        lireVote<string>(vote, "TITRE"),
        lireVote<bigint>(vote, "DATE_DEBUT"),
        lireVote<bigint>(vote, "DATE_FIN"),
        lireVote<bigint>(vote, "GROUPE"),
        lireVote<Hex>(vote, "RACINE_ADRESSES"),
        lireVote<readonly bigint[]>(vote, "resultats"),
        lireVote<bigint>(vote, "nbOptions")
    ]);
    const [options, listes, inscriptions, votes, maintenant] = await Promise.all([
        Promise.all(Array.from({ length: Number(nbOptions) }, (_, i) => lireVote<string>(vote, "options", [BigInt(i)]))),
        evenementsVote<{ adresses: readonly Address[] }>(vote, "ListeVotants"),
        evenementsVote<{ votant: Address; empreinte: bigint }>(vote, "Inscrit"),
        evenementsVote<{ option: bigint; nullifier: bigint }>(vote, "AVote"),
        heureBlockchain()
    ]);

    // La création du vote : l'heure du bloc où la liste a été publiée (juste après le déploiement).
    const creation = listes[0] ? (await lecteur.getBlock({ blockNumber: listes[0].blockNumber })).timestamp : maintenant;

    // La liste publiée (tous les paquets), et sa racine comparée à celle du contrat.
    const liste = listes.flatMap((e) => e.args.adresses.map((a) => getAddress(a)));
    const arbre = liste.length
        ? StandardMerkleTree.of(
              liste.map((a): [string] => [a]),
              ["address"]
          )
        : null;

    return {
        vote,
        titre,
        creation,
        debut,
        fin,
        groupe,
        racine,
        resultats,
        options,
        liste,
        arbre,
        listeConforme: !!arbre && arbre.root === racine,
        inscrits: inscriptions.map((e) => ({ votant: getAddress(e.args.votant), empreinte: e.args.empreinte, transaction: e.transactionHash })),
        votes: votes.map((v) => ({ option: v.args.option, nullifier: v.args.nullifier, transaction: v.transactionHash })),
        nullifiersVus: new Set(votes.map((v) => v.args.nullifier)),
        maintenant,
        phase: phaseDuVote(maintenant, debut, fin)
    };
}
