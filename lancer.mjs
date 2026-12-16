// Lance le backend ou le frontend en une commande, depuis la racine du projet :
//   npm run backend     ou   pnpm backend      (avec des adresses à créditer : npm run backend -- 0xADRESSE)
//   npm run frontend    ou   pnpm frontend
// 1. installe les dépendances du dossier, avec le même outil que la commande (npm ou pnpm),
// 2. lance le dossier : backend/script/demarrer.mjs, ou Vite pour le frontend.

import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const [partie, ...args] = process.argv.slice(2);
if (partie !== "backend" && partie !== "frontend") {
    console.error("Utilisation : node lancer.mjs backend|frontend");
    process.exit(1);
}
const dossier = fileURLToPath(new URL(partie, import.meta.url));

// npm et pnpm indiquent qui lance la commande (ex. « pnpm/10.12.1 npm/? node/v22… »). Par défaut : npm.
const outil = (process.env.npm_config_user_agent ?? "npm").split("/")[0] === "pnpm" ? "pnpm" : "npm";
// Sous Windows, npm et pnpm sont des fichiers .cmd : il faut passer par le shell.
const shell = process.platform === "win32";

console.log(`== Dépendances de ${partie}/ (${outil} install)`);
const installation = spawnSync(outil, ["install"], { cwd: dossier, stdio: "inherit", shell });
if (installation.status !== 0) process.exit(installation.status ?? 1);

const enfant =
    partie === "backend"
        ? spawn(process.execPath, ["script/demarrer.mjs", ...args], { cwd: dossier, stdio: "inherit" })
        : spawn(outil, ["run", "dev"], { cwd: dossier, stdio: "inherit", shell });

// Ctrl+C arrive aussi au programme lancé : on attend qu'il s'arrête (anvil enregistre son état).
process.on("SIGINT", () => {});
enfant.on("exit", (code) => process.exit(code ?? 0));
