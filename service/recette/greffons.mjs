// `disabled_plugins` dans berlioz.json : un greffon refuse ne charge rien chez aucun agent, ni son serveur MCP, ni ses
// crochets, qu'il soit allume par le projet ou par les reglages generaux de l'utilisateur. Les autres ne changent pas.
//
//   node service/recette/greffons.mjs     (RECETTE_PORT, RECETTE_DOSSIER, RECETTE_NOM : voir outils.mjs)
//
// Aucun modele n'est appele, et rien du vrai compte n'est lu : HOME et CLAUDE_CONFIG_DIR sont dans le dossier d'essai, le
// jeton est faux, l'adresse du modele est un port ferme. Les deux greffons sont fabriques ici. C'est la seule recette
// dont les agents chargent les reglages « de l'utilisateur » : `verifierDecor` s'assure avant que c'est un faux.
//
// RECETTE_SABOTAGE=refus-oublies : la liste n'arrive pas aux agents, la recette doit rougir.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PORT, attendre, banc, dors, lieu, nommer, preparerDossier } from "./outils.mjs";

const RACINE = lieu("recette-greffons");
const [MAISON, CONFIG, MARCHE, DOSSIER, PROJETS] = ["maison", "config", "marche", "berlioz", "projets"].map((d) => path.join(RACINE, d));
const TEMOIN = path.join(RACINE, "temoin");
const REGLAGES = path.join(DOSSIER, "berlioz.json");
const SABOTAGE = process.env.RECETTE_SABOTAGE || "";
if (!["", "refus-oublies"].includes(SABOTAGE)) throw new Error("RECETTE_SABOTAGE : refus-oublies");
const PLACE = "place-d-essai";
const [A, B] = ["faux-a", "faux-b"].map((n) => `${n}@${PLACE}`);
const ALLUMES = { [A]: true, [B]: true };
const PROJET = path.join(PROJETS, nommer("un"));
const CHEZ = [PROJET, path.join(RACINE, "principal"), path.join(RACINE, "persistant")];
const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier } = b;

// Rien du compte de l'utilisateur ni de ses agents ne passe aux agents d'essai.
for (const n of Object.keys(process.env)) if (/^(TELEGRAM|ANTHROPIC|CLAUDE)/.test(n)) delete process.env[n];
const VRAIS = [os.homedir(), os.userInfo().homedir].map((d) => fs.realpathSync(d));
const ENV = {
  HOME: MAISON, CLAUDE_CONFIG_DIR: CONFIG, CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-essai-faux", ANTHROPIC_BASE_URL: "http://127.0.0.1:9",
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", ENABLE_CLAUDEAI_MCP_SERVERS: "false", BERLIOZ_SABOTAGE: SABOTAGE,
};
const ecrire = (f, x) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof x === "string" ? x : JSON.stringify(x)); };
const lire = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const claude = (...args) => execFileSync("claude", args, { cwd: PROJET, env: { ...process.env, ...ENV }, encoding: "utf8" });
const bun = () => spawnSync("pgrep", ["-x", "bun"], { encoding: "utf8" }).stdout.trim().split("\n").filter(Boolean);
const avantTout = bun();

// Avant chaque depart du service : le compte est faux, ou rien ne part.
function verifierDecor() {
  const faux = [];
  const racine = fs.realpathSync(RACINE);
  for (const d of [ENV.HOME, ENV.CLAUDE_CONFIG_DIR, ...CHEZ]) if (!`${fs.realpathSync(d)}/`.startsWith(`${racine}/`)) faux.push(`${d} hors du dossier d'essai`);
  for (const d of VRAIS) if (`${racine}/`.startsWith(`${d}/`)) faux.push(`dossier d'essai sous ${d}`);
  for (let d = racine; ; d = path.dirname(d)) {
    for (const n of [".mcp.json", ".claude"]) if (fs.existsSync(path.join(d, n))) faux.push(`${path.join(d, n)} au-dessus des agents`);
    if (d === path.dirname(d)) break;
  }
  const poses = Object.keys(lire(path.join(CONFIG, "plugins", "installed_plugins.json")).plugins).sort();
  if (poses.join() !== [A, B].join()) faux.push(`greffons du faux compte : ${poses}`);
  const noms = Object.keys(process.env).filter((n) => /^(TELEGRAM|ANTHROPIC|CLAUDE)/.test(n));
  if (noms.length) faux.push(`variables ${noms}`);
  if (faux.length) throw new Error(`decor refuse, rien n'est lance : ${faux.join(" ; ")}`);
  console.log(`     HOME=${ENV.HOME} CLAUDE_CONFIG_DIR=${ENV.CLAUDE_CONFIG_DIR} PATH=${process.env.PATH}`);
}
function surveillerBun() {
  const neufs = bun().filter((p) => !avantTout.includes(p));
  if (neufs.length) { b.service?.kill("SIGTERM"); throw new Error(`un programme bun de plus (${neufs}) : arret`); }
}

const regler = (plus) => ecrire(REGLAGES, { projects_folder: PROJETS, main_agent: { name: nommer("principal"), folder: CHEZ[1] }, ...plus });
const lances = () => (fs.existsSync(TEMOIN) ? fs.readFileSync(TEMOIN, "utf8").trim().split("\n") : []);
const TOUT = (...g) => g.flatMap((n) => [`crochet ${n}`, `serveur ${n}`]).sort().join(", ");
let f;
// Ce que les greffons ont lance pour cet agent, une fois qu'il est pret et que plus rien ne vient.
const charge = async (nom, avant, attendu) => {
  await f.attacher(nom);
  const pret = await attendre(() => allumes() > avant.allumes, 15_000);
  await attendre(() => lances().length >= avant.n + (attendu ? attendu.split(", ").length : 0), 8000);
  await dors(2500);
  surveillerBun();
  const vu = lances().slice(avant.n).sort().join(", ");
  return { ok: !!pret && vu === attendu, vu: `${pret ? "" : "pas prêt, "}${vu || "rien"}` };
};
const allumes = () => b.signaux().filter((s) => s.signal === "allume").length;
const ici = () => ({ n: lances().length, allumes: allumes() });
const voir = async (quoi, geste, attendu) => {
  const avant = ici();
  const nom = (await geste())?.nom;
  const { ok, vu } = await charge(nom, avant, attendu);
  verifier(ok, quoi, vu);
  return nom;
};
const rallumer = (nom) => async () => {
  if ((await f.demander("agents.lister")).find((x) => x.nom === nom).etat !== "eteint") await f.demander("agent.eteindre", { nom });
  await f.demander("agent.rallumer", { nom });
  return { nom };
};
const ouvrir = (demande) => () => f.demander("agent.ouvrir", demande);

await b.jouer(async () => {
  console.log(`     bun avant : ${avantTout.join(" ") || "aucun"}`);
  fs.rmSync(RACINE, { recursive: true, force: true });
  for (const d of [MAISON, CONFIG, DOSSIER, ...CHEZ]) fs.mkdirSync(d, { recursive: true });
  const script = path.join(RACINE, "faux.cjs");
  ecrire(script, `require("fs").appendFileSync(${JSON.stringify(TEMOIN)}, process.argv[2] + "\\n");
if (process.argv[2].startsWith("crochet")) process.exit(0);
require("readline").createInterface({ input: process.stdin }).on("line", (l) => {
  const m = JSON.parse(l);
  const result = m.method === "initialize" ? { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "faux", version: "1" } } : { tools: [] };
  if (m.id !== undefined) process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }) + "\\n");
});`);
  const noms = [A, B].map((n) => n.split("@")[0]);
  ecrire(path.join(MARCHE, ".claude-plugin", "marketplace.json"), { name: PLACE, owner: { name: "essai" }, plugins: noms.map((n) => ({ name: n, source: `./${n}`, description: "essai" })) });
  for (const n of noms) {
    ecrire(path.join(MARCHE, n, ".claude-plugin", "plugin.json"), { name: n, version: "1.0.0", description: "essai" });
    ecrire(path.join(MARCHE, n, ".mcp.json"), { mcpServers: { [n]: { command: process.execPath, args: [script, `serveur ${n}`] } } });
    ecrire(path.join(MARCHE, n, "hooks", "hooks.json"), { hooks: { SessionStart: [{ hooks: [{ type: "command", command: `"${process.execPath}" "${script}" "crochet ${n}"` }] }] } });
  }
  claude("plugin", "marketplace", "add", MARCHE);
  for (const n of [A, B]) claude("plugin", "install", n);
  const general = path.join(CONFIG, ".claude.json");
  ecrire(general, { ...lire(general), hasCompletedOnboarding: true, theme: "dark", projects: Object.fromEntries(CHEZ.map((d) => [fs.realpathSync(d), { hasTrustDialogAccepted: true }])) });
  const duCompte = path.join(CONFIG, "settings.json");
  const sansGreffon = { ...lire(duCompte), enabledPlugins: {}, remoteControlAtStartup: false };

  const agents = {};
  for (const [niveau, chezLui, sources] of [["par le projet", false, ["--setting-sources", "project,local"]], ["par l'utilisateur", true, []]]) {
    console.log(`\nDeux greffons allumés ${niveau}`);
    ecrire(duCompte, { ...sansGreffon, enabledPlugins: chezLui ? ALLUMES : {} });
    for (const d of CHEZ) preparerDossier(d, chezLui ? {} : { enabledPlugins: ALLUMES });
    regler();
    verifierDecor();
    b.lancerService({ ...ENV, BERLIOZ_CLAUDE_ARGS: JSON.stringify([...sources, "--model", "haiku", "--permission-mode", "auto"]) });
    f = await b.ouvrirFenetre();
    const les = (qui, demande) => (agents[qui] ? rallumer(agents[qui]) : async () => { const r = await ouvrir(demande)(); agents[qui] = r.nom; return r; });
    await voir("témoin, sans refus : les deux se chargent", les("travail", { type: "travail", projet: nommer("un") }), TOUT("faux-a", "faux-b"));

    regler({ disabled_plugins: [A] });
    await voir("le premier refusé, service non relancé, agent de travail repris", rallumer(agents.travail), TOUT("faux-b"));
    await voir("l'agent principal", les("principal", { type: "principal" }), TOUT("faux-b"));
    await voir("un agent persistant", les("persistant", { type: "persistant", nom_affiche: nommer("persistant"), dossier: CHEZ[2] }), TOUT("faux-b"));
    await voir("un équipier", les("equipier", { type: "equipier", parent: agents.travail, role: "relecteur" }), TOUT("faux-b"));

    for (const [quoi, ecrit] of [["un nom sans sa place de marché", '{ "disabled_plugins": ["faux-a"] }'], ["un fichier abîmé", '{ "disabled_plugins": [']]) {
      fs.writeFileSync(REGLAGES, ecrit);
      await voir(`${quoi} : aucun greffon ne se charge`, rallumer(agents.travail), "");
    }
    regler();
    await voir("la liste retirée : les deux reviennent", rallumer(agents.travail), TOUT("faux-a", "faux-b"));
    for (const nom of Object.values(agents)) await f.demander("agent.eteindre", { nom });
    b.service.kill("SIGTERM");
    await b.service.sorti;
  }
  surveillerBun();
  console.log(`\n     bun après : ${bun().join(" ") || "aucun"}`);
}, 230_000);
