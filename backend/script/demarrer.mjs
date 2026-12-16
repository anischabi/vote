// Lance tout le backend en une commande, depuis backend/ : npm start
//   1. forge build : compile les contrats (l'ABI sert au frontend).
//   2. anvil : la blockchain locale, avec son état sauvegardé dans anvil-etat.json.
//   3. Semaphore : déployé s'il n'est pas déjà sur anvil.
//   4. EntryPoint et SimpleAccountFactory (ERC-4337) : déployés s'ils ne sont pas déjà sur anvil.
//   5. 100 ETH pour chaque adresse donnée (comptes MetaMask) : npm run dev -- 0xADRESSE1 0xADRESSE2
//   6. le bundler Alto (ERC-4337) : http://127.0.0.1:4337
// Ctrl+C arrête anvil et Alto (anvil enregistre son état en s'arrêtant).
// Si anvil ou Alto tournent déjà (autre terminal), ils sont réutilisés.
// Windows, macOS et Linux : seulement Node et Foundry (forge, cast, anvil).
// Depuis la racine, npm run backend (ou pnpm backend) installe d'abord les dépendances.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

// Réglages par défaut = ceux du projet. Les variables d'environnement servent à une 2e chaîne en parallèle ou à mesurer
// le gas avec un autre Foundry (voir docs/resultats/etape12-resultats.md) :
//   PORT_RPC, PORT_ALTO : ports d'anvil et d'Alto (8545 et 4337 par défaut)
//   FOUNDRY_BIN : dossier de forge, cast et anvil (par défaut ~/.foundry/bin)
//   HARDFORK : ex. amsterdam (règles de gas de Glamsterdam), avec une limite de gas de bloc de 1 milliard
//   ETAT_ANVIL : fichier d'état d'anvil (anvil-etat.json par défaut), à changer pour ne pas mélanger deux chaînes
//   START_FRESH=1 : ajoute --start-fresh aux « forge script » (verrou de reprise de Foundry 1.10)
const PORT_RPC = process.env.PORT_RPC ?? "8545";
const PORT_ALTO = process.env.PORT_ALTO ?? "4337";
const HARDFORK = process.env.HARDFORK ?? "";
const ETAT_ANVIL = process.env.ETAT_ANVIL ?? "anvil-etat.json";
const OPTIONS_FORGE = process.env.START_FRESH ? ["--start-fresh"] : [];
const RPC = `http://127.0.0.1:${PORT_RPC}`;
const BUNDLER = `http://127.0.0.1:${PORT_ALTO}`;
// Adresse de Semaphore quand il est déployé en premier sur un anvil neuf (la même que frontend/src/config.ts).
const SEMAPHORE = "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0";
// Adresses d'EntryPoint 0.7 et de SimpleAccountFactory quand ils sont déployés juste après Semaphore
// sur un anvil neuf (les mêmes que frontend/src/config.ts).
const ENTRYPOINT = "0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9";
const FABRIQUE = "0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9";
// Comptes d'anvil : clés publiques, à ne JAMAIS utiliser sur un vrai réseau.
// Compte 0 : déploie. Compte 7 : Alto envoie handleOps avec lui (l'exécuteur). Compte 8 : Alto recharge l'exécuteur.
const CLE_ANVIL = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const CLE_EXECUTEUR_ALTO = "0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356";
const CLE_UTILITAIRE_ALTO = "0xdbda1821b80551c9d65939329250298aa3472ba22feea921c0cf5d620ea67b97";

// Les chemins (script/, node_modules/, anvil-etat.json) sont relatifs à backend/, d'où que le script soit lancé.
process.chdir(fileURLToPath(new URL("..", import.meta.url)));

// Foundry installé par foundryup est dans ~/.foundry/bin, qui n'est pas toujours dans le PATH
// (ex. terminal ouvert avant l'installation, ou shell non configuré par foundryup).
const binFoundry = process.env.FOUNDRY_BIN ?? join(process.env.FOUNDRY_DIR ?? join(homedir(), ".foundry"), "bin");
if (existsSync(binFoundry)) process.env.PATH = `${binFoundry}${delimiter}${process.env.PATH}`;
const SANS_FOUNDRY = "introuvable. Installer Foundry : curl -L https://foundry.paradigm.xyz | bash, puis foundryup (voir README.md)";

// ---------- Outils ----------

const enfants = []; // anvil et Alto, s'ils ont été lancés ici
let arret = false;

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const etape = (texte) => console.log(`\n== ${texte}`);

// Lance une commande et attend sa fin. silencieux : sa sortie n'est affichée qu'en cas d'échec.
// Asynchrone (spawn, et non spawnSync) : pendant que forge ou cast travaillent, ce programme continue
// de lire ce qu'affiche anvil. Avec spawnSync, il ne lisait plus rien : le tuyau d'anvil se remplissait,
// anvil restait bloqué en écrivant son journal, et forge attendait anvil sans fin.
function executer(commande, args, { silencieux = false } = {}) {
    return new Promise((resoudre, rejeter) => {
        const enfant = spawn(commande, args, { stdio: silencieux ? "pipe" : "inherit" });
        let sortie = "";
        let erreurs = "";
        enfant.stdout?.on("data", (morceau) => (sortie += morceau));
        enfant.stderr?.on("data", (morceau) => (erreurs += morceau));
        enfant.on("error", (e) => rejeter(e.code === "ENOENT" ? new Error(`« ${commande} » ${SANS_FOUNDRY}`) : e));
        enfant.on("close", (code) => {
            if (code === 0) return resoudre(sortie.trim());
            if (silencieux) console.error(sortie, erreurs);
            rejeter(new Error(`échec de : ${commande} ${args.join(" ")}`));
        });
    });
}

// Le service répond-il ? (n'importe quelle réponse HTTP suffit)
async function repond(url, corps) {
    try {
        await fetch(url, corps && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
        return true;
    } catch {
        return false;
    }
}

async function attendre(url, corps, secondes) {
    for (let i = 0; i < secondes * 2; i++) {
        if (await repond(url, corps)) return true;
        await pause(500);
    }
    return false;
}

// Lance un programme qui reste allumé. Chaque ligne qu'il affiche est précédée de son nom.
function demarrer(nom, commande, args) {
    const enfant = spawn(commande, args, { stdio: ["ignore", "pipe", "pipe"] });
    for (const flux of [enfant.stdout, enfant.stderr]) {
        createInterface({ input: flux }).on("line", (ligne) => console.log(`[${nom}] ${ligne}`));
    }
    enfant.on("error", (e) => {
        console.error(e.code === "ENOENT" ? `\nERREUR : « ${commande} » ${SANS_FOUNDRY}` : e);
        arreterTout(1, false);
    });
    enfant.on("exit", (code) => {
        enfants.splice(enfants.indexOf(enfant), 1);
        if (!arret) {
            console.error(`\nERREUR : ${nom} s'est arrêté (code ${code}).`);
            arreterTout(1, false);
        } else if (enfants.length === 0) process.exit(process.exitCode ?? 0);
    });
    enfants.push(enfant);
}

// parCtrlC : anvil et Alto ont déjà reçu Ctrl+C du terminal, on attend qu'ils finissent
// (anvil enregistre son état). Sinon (erreur), on les arrête nous-mêmes.
function arreterTout(code, parCtrlC) {
    if (arret) return;
    arret = true;
    process.exitCode = code;
    if (enfants.length === 0) process.exit(code);
    if (!parCtrlC) for (const e of enfants) e.kill("SIGINT");
    setTimeout(() => {
        for (const e of enfants) e.kill("SIGKILL");
        process.exit(code);
    }, 5000).unref();
}

process.on("SIGINT", () => {
    console.log("\nArrêt d'anvil et d'Alto…");
    arreterTout(0, true);
});
process.on("SIGTERM", () => arreterTout(0, false));

// ---------- Les étapes ----------

async function principal() {
    const adresses = process.argv.slice(2);
    const invalide = adresses.find((a) => !/^0x[0-9a-fA-F]{40}$/.test(a));
    if (invalide) throw new Error(`adresse invalide : ${invalide}`);

    // Les contrats importent Semaphore et OpenZeppelin depuis node_modules/ (voir foundry.toml).
    if (!existsSync("node_modules/@semaphore-protocol/contracts")) {
        throw new Error("dépendances absentes. À la racine : npm run backend (ou pnpm backend), qui les installe.");
    }

    etape("1/6 Compilation des contrats (forge build)");
    // Sortie affichée seulement en cas d'erreur (sinon, des dizaines d'avertissements de style).
    await executer("forge", ["build"], { silencieux: true });
    console.log("Contrats compilés (out/).");

    etape("2/6 Blockchain locale (anvil)");
    const requeteBloc = { jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] };
    if (await repond(RPC, requeteBloc)) {
        console.log(`anvil tourne déjà sur ${RPC} : réutilisé.`);
    } else {
        const chaineNeuve = !existsSync(ETAT_ANVIL);
        // --disable-code-size-limit : EntryPoint, compilé sans optimiseur, dépasse 24 576 octets.
        demarrer("anvil", "anvil", [
            "--state", ETAT_ANVIL, "--disable-code-size-limit", "--port", PORT_RPC,
            ...(HARDFORK ? ["--hardfork", HARDFORK, "--gas-limit", "1000000000"] : [])
        ]);
        if (!(await attendre(RPC, requeteBloc, 30))) throw new Error(`anvil ne répond pas sur ${RPC} après 30 secondes.`);
        console.log(`anvil répond sur ${RPC}.`);
        if (chaineNeuve) {
            // MetaMask se souvient du dernier bloc vu sur l'ancienne chaîne. Si la chaîne neuve est plus courte,
            // il demande un bloc qui n'existe pas et affiche « An internal error was received ».
            // 10 000 blocs vides, minés d'un coup (intervalle 0 : l'horloge n'avance pas), dépassent ce souvenir.
            await executer("cast", ["rpc", "anvil_mine", "0x2710", "0x0", "--rpc-url", RPC], { silencieux: true });
            console.log("Chaîne neuve : 10 000 blocs vides minés (MetaMask se souvient du dernier bloc de l'ancienne chaîne).");
        }
        // anvil recharge anvil-etat.json avec l'heure de son dernier arrêt : ses nouveaux blocs seraient EN RETARD
        // sur l'heure réelle. Or Alto vérifie les dates des votes avec l'heure réelle, et le contrat avec l'heure
        // du bloc : les deux doivent concorder. On remet donc anvil à l'heure réelle.
        const dernierBloc = Number(await executer("cast", ["block", "latest", "-f", "timestamp", "--rpc-url", RPC], { silencieux: true }));
        const maintenant = Math.floor(Date.now() / 1000);
        if (dernierBloc < maintenant) {
            await executer("cast", ["rpc", "anvil_setTime", String(maintenant), "--rpc-url", RPC], { silencieux: true });
            console.log(`Horloge d'anvil remise à l'heure réelle (elle avait ${maintenant - dernierBloc} s de retard).`);
        } else if (dernierBloc > maintenant + 5) {
            console.log(
                `ATTENTION : l'horloge d'anvil a ${dernierBloc - maintenant} s d'avance sur l'heure réelle (des tests l'ont avancée). ` +
                    `Alto refusera les votes. Pour repartir à l'heure : arrêter, supprimer anvil-etat.json, relancer.`
            );
        }
    }

    etape("3/6 Semaphore");
    const codeSemaphore = () => executer("cast", ["code", SEMAPHORE, "--rpc-url", RPC], { silencieux: true });
    if ((await codeSemaphore()) !== "0x") {
        console.log(`Déjà déployé à ${SEMAPHORE}.`);
    } else {
        await executer("forge", ["script", "script/DeploySemaphore.s.sol", "--rpc-url", RPC, "--private-key", CLE_ANVIL, "--broadcast", ...OPTIONS_FORGE], {
            silencieux: true
        });
        // Ailleurs qu'à l'adresse attendue (anvil avait déjà servi) : le frontend ne le trouverait pas.
        if ((await codeSemaphore()) === "0x") {
            throw new Error(`Semaphore n'est pas à ${SEMAPHORE}. Arrêter anvil, supprimer backend/anvil-etat.json, relancer.`);
        }
        console.log(`Déployé à ${SEMAPHORE}.`);
    }

    etape("4/6 EntryPoint et SimpleAccountFactory (ERC-4337)");
    const codeDe = (adresse) => executer("cast", ["code", adresse, "--rpc-url", RPC], { silencieux: true });
    if ((await codeDe(ENTRYPOINT)) !== "0x" && (await codeDe(FABRIQUE)) !== "0x") {
        console.log(`Déjà déployés : EntryPoint ${ENTRYPOINT}, fabrique ${FABRIQUE}.`);
    } else {
        await executer(
            "forge",
            ["script", "script/DeployERC4337.s.sol", "--rpc-url", RPC, "--private-key", CLE_ANVIL, "--broadcast", ...OPTIONS_FORGE, "--disable-code-size-limit"],
            { silencieux: true }
        );
        // Ailleurs qu'aux adresses attendues (anvil avait déjà servi) : le frontend ne les trouverait pas.
        if ((await codeDe(ENTRYPOINT)) === "0x" || (await codeDe(FABRIQUE)) === "0x") {
            throw new Error(`EntryPoint ou la fabrique ne sont pas aux adresses attendues. Arrêter anvil, supprimer backend/anvil-etat.json, relancer.`);
        }
        console.log(`Déployés : EntryPoint ${ENTRYPOINT}, fabrique ${FABRIQUE}.`);
    }

    etape("5/6 ETH pour les comptes donnés");
    if (adresses.length === 0) console.log("Aucune adresse donnée (les comptes d'anvil ont déjà 10 000 ETH).");
    for (const adresse of adresses) {
        await executer("cast", ["send", adresse, "--value", "100ether", "--private-key", CLE_ANVIL, "--rpc-url", RPC], { silencieux: true });
        const solde = await executer("cast", ["balance", adresse, "--ether", "--rpc-url", RPC], { silencieux: true });
        console.log(`100 ETH envoyés à ${adresse} (solde : ${solde} ETH).`);
    }

    etape("6/6 Bundler Alto (ERC-4337)");
    const requeteAlto = { jsonrpc: "2.0", id: 1, method: "eth_supportedEntryPoints", params: [] };
    if (await repond(BUNDLER, requeteAlto)) {
        console.log(`Alto tourne déjà sur ${BUNDLER} : réutilisé.`);
    } else {
        // Lancé avec Node directement (et non npx) : fonctionne aussi sous Windows.
        // --safe-mode false : en local, Alto ne vérifie pas les règles ERC-7562 (stake, stockage lu).
        // --log-level warn : seulement les avertissements et les erreurs (sinon une ligne par bloc).
        demarrer("alto", process.execPath, [
            "node_modules/@pimlico/alto/esm/cli/alto.js",
            "--entrypoints", ENTRYPOINT,
            "--rpc-url", RPC,
            "--executor-private-keys", CLE_EXECUTEUR_ALTO,
            "--utility-private-key", CLE_UTILITAIRE_ALTO,
            "--safe-mode", "false",
            "--port", PORT_ALTO,
            "--log-level", "warn",
            // Sans CORS, le navigateur refuse de lire les réponses d'Alto (autre port que la page) : « HTTP request failed ».
            "--enable-cors", "true"
        ]);
        if (!(await attendre(BUNDLER, requeteAlto, 60))) throw new Error(`Alto ne répond pas sur ${BUNDLER} après 60 secondes.`);
        console.log(`Alto répond sur ${BUNDLER}.`);
    }

    console.log(`
Backend prêt.
  Blockchain (anvil) : ${RPC}  (Chain ID 31337)
  Semaphore          : ${SEMAPHORE}
  EntryPoint         : ${ENTRYPOINT}
  Fabrique           : ${FABRIQUE}
  Bundler (Alto)     : ${BUNDLER}
Frontend : dans un autre terminal, à la racine du projet : npm run frontend (ou pnpm frontend)`);
    if (enfants.length === 0) console.log("anvil et Alto tournaient déjà : rien d'autre à faire ici.");
    else console.log("Ctrl+C pour arrêter anvil et Alto.\n");
}

principal().catch((e) => {
    console.error(`\nERREUR : ${e.message}`);
    arreterTout(1, false);
});
