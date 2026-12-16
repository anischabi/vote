// Crée un vote (sans la page) : VoteAnonyme, son VotePaymaster, le dépôt, puis la liste des adresses.
// Les mêmes 4 étapes que frontend/src/modules/organisation/creation.ts, avec le compte 0 d'anvil comme organisateur.
//   node js/creer-vote.mjs [TITRE] [DEBUT_DANS_SECONDES] [DUREE_SECONDES]
// RPC=http://127.0.0.1:8645 pour une autre chaîne. COUT_MAX et DEPOT (en ETH) règlent le plafond et le dépôt du paymaster.
// Les adresses autorisées sont lues dans election-simulee-adresses.txt (écrit par « preparer »).
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, getAddress, http, parseEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";

const RPC = process.env.RPC ?? "http://127.0.0.1:8545";
const SEMAPHORE = "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0";
const ENTRYPOINT = "0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9";
const FABRIQUE = "0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9";
const CLE_ANVIL = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"; // compte 0 d'anvil, publique
const COUT_MAX = parseEther(process.env.COUT_MAX ?? "0.01");
const DEPOT = parseEther(process.env.DEPOT ?? "1");

const [titre = "Mesure anvil", debutDans = "120", duree = "3600"] = process.argv.slice(2);
const artefact = (f) => JSON.parse(readFileSync(f, "utf8"));
const vote = artefact("out/VoteAnonyme.sol/VoteAnonyme.json");
const paymaster = artefact("out/VotePaymaster.sol/VotePaymaster.json");

const adresses = readFileSync("election-simulee-adresses.txt", "utf8").split("\n").filter(Boolean).map((a) => getAddress(a));
const racine = StandardMerkleTree.of(adresses.map((a) => [a]), ["address"]).root;

const compte = privateKeyToAccount(CLE_ANVIL);
const lecteur = createPublicClient({ chain: foundry, transport: http(RPC) });
const organisateur = createWalletClient({ account: compte, chain: foundry, transport: http(RPC) });
const recu = (hash) => lecteur.waitForTransactionReceipt({ hash });

const debut = BigInt(Math.floor(Date.now() / 1000) + Number(debutDans));
const fin = debut + BigInt(duree);

console.log(`1/4 Déploiement de VoteAnonyme (début dans ${debutDans} s, durée ${duree} s)…`);
const rVote = await recu(await organisateur.deployContract({ abi: vote.abi, bytecode: vote.bytecode.object, args: [SEMAPHORE, titre, debut, fin, ["Oui", "Non"], racine] }));
console.log(`    vote ${rVote.contractAddress}  gas ${rVote.gasUsed}`);

console.log("2/4 Déploiement du paymaster…");
const rPay = await recu(await organisateur.deployContract({ abi: paymaster.abi, bytecode: paymaster.bytecode.object, args: [ENTRYPOINT, rVote.contractAddress, FABRIQUE, COUT_MAX] }));
console.log(`    paymaster ${rPay.contractAddress}  gas ${rPay.gasUsed}`);

console.log("3/4 Dépôt du paymaster…");
const rDepot = await recu(await organisateur.writeContract({ address: rPay.contractAddress, abi: paymaster.abi, functionName: "deposit", value: DEPOT }));
console.log(`    dépôt ${DEPOT} wei  gas ${rDepot.gasUsed}`);

console.log(`4/4 Publication de la liste (${adresses.length} adresses)…`);
const rListe = await recu(await organisateur.writeContract({ address: rVote.contractAddress, abi: vote.abi, functionName: "publierAdresses", args: [adresses] }));
console.log(`    liste  gas ${rListe.gasUsed}`);

console.log(`\nVote créé : ${rVote.contractAddress}\nDébut du vote : ${new Date(Number(debut) * 1000).toLocaleTimeString()}  Fin : ${new Date(Number(fin) * 1000).toLocaleTimeString()}`);
process.exit(0);
