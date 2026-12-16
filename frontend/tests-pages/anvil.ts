// Ce que les tests font directement sur anvil, sans la page : créer un vote, lire le paymaster.
// Aucun test n'avance l'horloge d'anvil : Alto vérifie les dates avec l'heure réelle, les deux doivent concorder.
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, getAddress, http, parseAbi, parseEther, type Abi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";

const SEMAPHORE: Address = "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0";
// EntryPoint 0.7 et la fabrique déployés par npm run dev (backend/script/DeployERC4337.s.sol), les mêmes que frontend/src/config.ts.
const ENTRYPOINT: Address = "0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9";
const FABRIQUE: Address = "0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9";
const artefactPaymaster = JSON.parse(readFileSync(new URL("../../backend/out/VotePaymaster.sol/VotePaymaster.json", import.meta.url), "utf8")) as {
    abi: Abi;
    bytecode: { object: Hex };
};
const artefact = JSON.parse(readFileSync(new URL("../../backend/out/VoteAnonyme.sol/VoteAnonyme.json", import.meta.url), "utf8")) as {
    abi: Abi;
    bytecode: { object: Hex };
};

// Comptes d'anvil (clés publiques, jamais sur un vrai réseau).
export const ORGANISATEUR: Address = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"; // compte 0
export const ALICE: Address = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"; // compte 1
export const BOB: Address = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"; // compte 2
export const CAROL: Address = "0x90F79bf6EB2c4f870365E785982E1f101E93b906"; // compte 3
export const HORS_LISTE: Address = "0x976EA74026E726554dB657fA54763abd0C3a0aa9"; // compte 6
export const ALTO: Address = "0x14dC79964da2C08b23698B3D3cc7Ca32193d9955"; // compte 7 : Alto envoie handleOps avec lui

const transport = http("http://127.0.0.1:8545");
const lecteur = createPublicClient({ chain: foundry, transport });
const organisateur = createWalletClient({
    account: privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"),
    chain: foundry,
    transport
});

// Comme la page : l'heure retenue est la plus grande entre le dernier bloc et l'heure réelle.
async function maintenant(): Promise<bigint> {
    const bloc = (await lecteur.getBlock()).timestamp;
    const reel = BigInt(Math.floor(Date.now() / 1000));
    return bloc > reel ? bloc : reel;
}

// Crée un vote Oui/Non (début dans 1 h, fin dans 2 h) et publie la liste.
export async function creerVote(votants: Address[]): Promise<{ adresse: Address; debut: bigint }> {
    const arbre = StandardMerkleTree.of(
        votants.map((a): [string] => [a]),
        ["address"]
    );
    const debut = (await maintenant()) + 3600n;
    const hash = await organisateur.deployContract({
        abi: artefact.abi,
        bytecode: artefact.bytecode.object,
        args: [SEMAPHORE, "Vote de test", debut, debut + 3600n, ["Oui", "Non"], arbre.root]
    });
    const adresse = (await lecteur.waitForTransactionReceipt({ hash })).contractAddress;
    if (!adresse) throw new Error("Le déploiement du vote a échoué.");
    const hashListe = await organisateur.writeContract({ address: adresse, abi: artefact.abi, functionName: "publierAdresses", args: [votants] });
    await lecteur.waitForTransactionReceipt({ hash: hashListe });
    return { adresse, debut };
}

// Crée un vote Oui/Non qui ouvre dans `delai` secondes D'HEURE RÉELLE, avec son paymaster et 1 ETH de dépôt.
// Pour ERC-4337 : Alto vérifie les dates du paymaster avec l'heure réelle, on ne peut donc pas avancer l'horloge d'anvil.
export async function creerVoteErc4337(votants: Address[], delai: number): Promise<{ adresse: Address; paymaster: Address; debut: bigint }> {
    const bloc = (await lecteur.getBlock()).timestamp;
    const reel = BigInt(Math.floor(Date.now() / 1000));
    if (bloc > reel + 5n) {
        throw new Error(`L'horloge d'anvil a ${bloc - reel} s d'avance sur l'heure réelle (tests qui l'ont avancée) : Alto refuserait les votes. Repartir d'une chaîne neuve.`);
    }
    const arbre = StandardMerkleTree.of(
        votants.map((a): [string] => [a]),
        ["address"]
    );
    const debut = reel + BigInt(delai);
    const hash = await organisateur.deployContract({
        abi: artefact.abi,
        bytecode: artefact.bytecode.object,
        args: [SEMAPHORE, "Vote de test ERC-4337", debut, debut + 600n, ["Oui", "Non"], arbre.root]
    });
    const adresse = (await lecteur.waitForTransactionReceipt({ hash })).contractAddress;
    if (!adresse) throw new Error("Le déploiement du vote a échoué.");
    const hashPaymaster = await organisateur.deployContract({
        abi: artefactPaymaster.abi,
        bytecode: artefactPaymaster.bytecode.object,
        args: [ENTRYPOINT, adresse, FABRIQUE, parseEther("0.01")]
    });
    const paymaster = (await lecteur.waitForTransactionReceipt({ hash: hashPaymaster })).contractAddress;
    if (!paymaster) throw new Error("Le déploiement du paymaster a échoué.");
    for (const h of [
        await organisateur.writeContract({ address: paymaster, abi: artefactPaymaster.abi, functionName: "deposit", value: parseEther("1") }),
        await organisateur.writeContract({ address: adresse, abi: artefact.abi, functionName: "publierAdresses", args: [votants] })
    ]) {
        await lecteur.waitForTransactionReceipt({ hash: h });
    }
    return { adresse, paymaster, debut };
}

// Attend que l'heure réelle atteigne `moment` (secondes Unix).
export async function attendreHeureReelle(moment: bigint): Promise<void> {
    const reste = Number(moment) * 1000 - Date.now();
    if (reste > 0) await new Promise((r) => setTimeout(r, reste + 1000));
}

// Nombre de transactions déjà envoyées par ce compte : s'il ne bouge pas, rien n'a été envoyé.
export function nbTransactions(adresse: Address): Promise<number> {
    return lecteur.getTransactionCount({ address: adresse });
}

// Le paymaster d'un vote : à quel vote il appartient (VOTE) et combien il a en dépôt dans l'EntryPoint (en wei).
export async function lirePaymaster(paymaster: Address): Promise<{ vote: Address; depot: bigint }> {
    const [vote, depot] = await Promise.all([
        lecteur.readContract({ address: paymaster, abi: parseAbi(["function VOTE() view returns (address)"]), functionName: "VOTE" }),
        lecteur.readContract({
            address: ENTRYPOINT,
            abi: parseAbi(["function balanceOf(address) view returns (uint256)"]),
            functionName: "balanceOf",
            args: [paymaster]
        })
    ]);
    return { vote, depot };
}

// La signature qu'anvil donne pour ce compte et ce texte : la même que celle obtenue par la page (le faux MetaMask
// demande à anvil de signer). Sert à vérifier que la page ne l'envoie nulle part.
export async function signatureAnvil(compte: Address, texte: string): Promise<Hex> {
    const hex = `0x${Buffer.from(texte, "utf8").toString("hex")}`;
    return (await lecteur.request({ method: "personal_sign" as "eth_chainId", params: [hex, compte] as never })) as unknown as Hex;
}

// Retire d'anvil les transactions mises de côté (nonce trop grand), pour ne pas gêner les tests suivants.
export async function viderTransactionsEnAttente(): Promise<void> {
    await lecteur.request({ method: "anvil_dropAllTransactions" as "eth_chainId" });
}

// L'adresse qui a envoyé la transaction du dernier vote (événement AVote) de ce vote : Alto, si tout va bien.
export async function expediteurDernierVote(vote: Address): Promise<Address> {
    const votes = await lecteur.getLogs({
        address: vote,
        event: parseAbi(["event AVote(uint256 option, uint256 nullifier)"])[0],
        fromBlock: 0n
    });
    const dernier = votes.at(-1);
    if (!dernier) throw new Error("Aucun vote sur la chaîne.");
    return getAddress((await lecteur.getTransaction({ hash: dernier.transactionHash })).from);
}
