// Un agent tue faute de memoire. Sous Linux, dans une unite passagere bornee a 700 Mo : rien d'autre sur la machine
// n'est concerne. Aucun Claude Code : un programme d'essai prend sa place, et grossit quand on le lui demande.
//
//   node service/recette/memoire.mjs [stop]     (stop : le reglage par defaut de systemd ; la recette doit echouer)
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { uniteSystemd } from "../src/session.mjs";
import { PORT, attendre, banc, dors, lieu, nommer, poserLanceur, preparerDossier } from "./outils.mjs";

const RACINE = lieu("recette-memoire");
const DOSSIER = path.join(RACINE, "berlioz");
const UNITE = `berlioz-essai-memoire-${process.pid}`;
const BORNE = ["MemoryMax=700M", "MemorySwapMax=0"];
const SIGNAL = fileURLToPath(new URL("../bin/berlioz-signal.cjs", import.meta.url));
const b = banc({ dossier: DOSSIER, port: PORT, permission: "manual" });
const { verifier } = b;
const montrer = (p) => spawnSync("systemctl", ["--user", "show", `${UNITE}.service`, "-p", p, "--value"], { encoding: "utf8" }).stdout.trim();

// Il dit qu'il a demarre, comme Claude Code, puis attend. « grossis » : 8 Mo toutes les 20 ms, jusqu'a la borne.
const FAUX = `#!${process.execPath}
const { spawn } = require("node:child_process");
if (process.argv.includes("--version")) { console.log("2.1.358 (essai)"); process.exit(0); }
const p = spawn(process.execPath, [${JSON.stringify(SIGNAL)}], { stdio: ["pipe", "ignore", "ignore"] });
p.stdin.end(JSON.stringify({ hook_event_name: "SessionStart", session_id: "essai", source: "startup" }));
let recu = "";
const pris = [];
process.stdin.on("data", (d) => { recu += d; if (recu.includes("grossis") && !pris.length) { pris.push(0); setInterval(() => pris.push(Buffer.alloc(8 << 20, 1)), 20); } });
setInterval(() => {}, 1000);
`;

async function jouer() {
  fs.rmSync(RACINE, { recursive: true, force: true });
  fs.mkdirSync(DOSSIER, { recursive: true });
  const projets = ["gros", "petit"].map(nommer);
  for (const p of projets) preparerDossier(path.join(RACINE, "projets", p));
  fs.writeFileSync(path.join(DOSSIER, "berlioz.json"), JSON.stringify({ dossier_projets: path.join(RACINE, "projets") }));
  const faux = path.join(RACINE, "claude");
  fs.writeFileSync(faux, FAUX, { mode: 0o755 });
  const commande = poserLanceur(path.join(RACINE, "pose"), { HOME: RACINE, CLAUDE_CONFIG_DIR: path.join(RACINE, "config"), BERLIOZ_CLAUDE: faux, BERLIOZ_DOSSIER: DOSSIER, BERLIOZ_PORT: PORT });
  const reglages = uniteSystemd({ commande }).split("\n").filter((l) => /^(StartLimit|Restart|KillMode|TimeoutStop|OOMPolicy)/.test(l))
    .map((l) => (process.argv[2] === "stop" ? l.replace("OOMPolicy=continue", "OOMPolicy=stop") : l));
  execFileSync("systemd-run", ["--user", `--unit=${UNITE}`, "--collect", ...[...reglages, ...BORNE].flatMap((l) => ["-p", l]), commande, "service"], { stdio: "pipe" });
  // Avant que quoi que ce soit ne grossisse.
  if (!verifier(montrer("MemoryMax") === String(700 * 1024 * 1024) && montrer("MemorySwapMax") === "0", "l'unité d'essai est bornée", `${montrer("MemoryMax")} octets, OOMPolicy ${montrer("OOMPolicy")}`)) return;
  const pid = montrer("MainPID");
  const f = await b.ouvrirFenetre();
  const noms = [];
  for (const projet of projets) noms.push((await f.demander("agent.ouvrir", { type: "travail", projet })).nom);
  const [gros, petit] = noms;
  verifier(await attendre(() => noms.every((n) => f.etats(n).at(-1) === "libre"), 10_000), "deux agents allumés", noms.join(", "));
  await dors(11_000); // le service a releve deux fois combien de programmes ont deja ete tues
  await f.demander("terminal.frappe", { nom: gros, donnees: "grossis\r" });
  verifier(await f.attendreEtat(gros, "interrompu", 20_000), "l'agent qui grossit est tué, et se dit interrompu", gros);
  const i = f.fiches(gros).at(-1)?.interruption;
  verifier(i?.cause === "memoire" && i.signal === 9, "sa raison", JSON.stringify(i));
  await dors(3000);
  const debout = verifier(montrer("ActiveState") === "active" && montrer("MainPID") === pid, "le service n'a pas été arrêté", `programme ${pid} puis ${montrer("MainPID")}`);
  verifier(f.etats(petit).at(-1) === "libre" && f.ws.readyState === 1, "l'autre agent non plus", f.etats(petit).join(", "));
  if (!debout) return; // tout est tombe avec lui : la suite n'a plus de sens
  f.evenements.length = 0;
  await f.demander("agent.rallumer", { nom: gros });
  verifier(await f.attendreEtat(gros, "libre", 10_000), "il se rallume");
  // Tue par quelqu'un : ce n'est pas la memoire. Le compte de tout a l'heure ne doit pas resservir.
  await dors(11_000);
  process.kill(JSON.parse(fs.readFileSync(path.join(DOSSIER, "agents", petit, "programme.json"), "utf8")).pid, "SIGKILL");
  verifier(await f.attendreEtat(petit, "interrompu", 5000), "un agent tué à la main");
  verifier(f.fiches(petit).at(-1).interruption.cause === "programme-arrete", "n'est pas dit tué par la mémoire", f.fiches(petit).at(-1).interruption.cause);
  f.ws.close();
}

await b.jouer(async () => {
  try {
    await jouer();
  } finally {
    spawnSync("systemctl", ["--user", "stop", `${UNITE}.service`]);
    spawnSync("systemctl", ["--user", "reset-failed", `${UNITE}.service`], { stdio: "ignore" });
    verifier(["inactive", ""].includes(montrer("ActiveState")), "l'unité d'essai est arrêtée");
  }
});
