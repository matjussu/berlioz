// Les serveurs MCP qu'un `.mcp.json` declare au-dessus d'un agent : Claude Code demande a l'utilisateur, et rien de ce
// que Berlioz tape n'y repond. Puis `disabled_mcp_servers` dans berlioz.json : ni question, ni lancement, pour aucun agent.
//
//   node service/recette/serveurs.mjs     (RECETTE_PORT, RECETTE_DOSSIER, RECETTE_NOM : voir outils.mjs)
//
// Aucun message ne part a un modele. Les serveurs sont faux : un script qui note chaque lancement dans un fichier temoin.
// C'est la seule recette dont les agents partent sans --strict-mcp-config. Les connecteurs du compte sont donc coupes et
// les greffons de l'utilisateur eteints dans chaque dossier d'essai.
//
// RECETTE_SABOTAGE=refus-oublies (la liste n'arrive pas aux agents) ou accord-aveugle (la confiance est rendue sans
// regarder ce que le projet approuve) : chacun doit rougir.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import xterm from "@xterm/headless";
import { PORT, attendre, banc, dors, lieu, nommer, preparerDossier } from "./outils.mjs";

const RACINE = lieu("recette-serveurs");
const PARENT = path.join(RACINE, "parent");
const DOSSIER = path.join(PARENT, "berlioz");
const PROJETS = path.join(PARENT, "projets");
const TEMOIN = path.join(RACINE, "temoin");
const REGLAGES = path.join(DOSSIER, "berlioz.json");
const SABOTAGE = process.env.RECETTE_SABOTAGE || "";
if (!["", "refus-oublies", "accord-aveugle"].includes(SABOTAGE)) throw new Error("RECETTE_SABOTAGE : refus-oublies ou accord-aveugle");
const SERVEURS = ["faux-a", "faux-b"];
// Claude Code se souvient des dossiers deja acceptes : des noms neufs a chaque passage.
const MARQUE = Date.now().toString(36);
const [CHOIX, PERDU, AVANCE, NEUF] = ["choix", "perdu", "avance", "neuf"].map((n) => nommer(`${n}-${MARQUE}`));
const PRINCIPAL = path.join(RACINE, "parent", `principal-${MARQUE}`);
const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier } = b;

const config = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
const greffons = (() => { try { return Object.keys(JSON.parse(fs.readFileSync(path.join(config, "settings.json"), "utf8")).enabledPlugins ?? {}); } catch { return []; } })();
const poser = (dossier, plus = {}) => preparerDossier(dossier, { enabledPlugins: Object.fromEntries(greffons.map((g) => [g, false])), ...plus });
const regler = (plus) => fs.writeFileSync(REGLAGES, JSON.stringify({ projects_folder: PROJETS, main_agent: { name: nommer("principal"), folder: PRINCIPAL }, ...plus }));
const lances = () => (fs.existsSync(TEMOIN) ? fs.readFileSync(TEMOIN, "utf8").trim().split("\n") : []);
const reponse = (dossier) => fs.existsSync(path.join(dossier, ".claude", "settings.local.json"));

let f;
const servir = async () => {
  b.lancerService({
    ENABLE_CLAUDEAI_MCP_SERVERS: "false", BERLIOZ_SABOTAGE: SABOTAGE,
    BERLIOZ_CLAUDE_ARGS: JSON.stringify(["--model", "haiku", "--setting-sources", "project,local", "--permission-mode", "auto"]),
  });
  f = await b.ouvrirFenetre();
};
// L'ecran d'un agent tel que l'utilisateur le voit, sans blancs : rejoue depuis ce que son terminal a envoye.
const ecran = async (nom) => {
  const t = new xterm.Terminal({ cols: 100, rows: 30, allowProposedApi: true });
  await new Promise((ok) => t.write(f.ecrans[nom] ?? "", ok));
  const { active } = t.buffer;
  return Array.from({ length: 30 }, (_, y) => active.getLine(active.viewportY + y)?.translateToString(true) ?? "").join("").replace(/\s+/g, "");
};
const voit = async (nom, motif, ms = 15_000) => {
  for (const fin = Date.now() + ms; ; await dors(200)) { if (motif.test(await ecran(nom))) return true; if (Date.now() > fin) return false; }
};
const QUESTION = /MCPserver(s)?foundinthisproject/;
const CONFIANCE = /Trustthisfolder/;
const SAISIE = /automodeon/;
const fiche = async (nom) => (await f.demander("agents.lister")).find((x) => x.nom === nom);
const taper = async (nom, ...touches) => { for (const donnees of touches) { await f.demander("terminal.frappe", { nom, donnees }); await dors(300); } };
const ouvrir = async (demande) => { const { nom } = await f.demander("agent.ouvrir", demande); await f.attacher(nom); return nom; };
// L'utilisateur accepte le dossier. La question des serveurs, s'il y en a une, est encore la.
const accepter = async (nom) => { await voit(nom, CONFIANCE); await dors(500); await taper(nom, "\x1b[B", "\r"); };
// Un agent pret, sans question, et pas un serveur de plus que `avant`.
const sansServeur = async (nom, quoi, avant) => {
  await f.attacher(nom);
  const libre = await attendreLibre(nom);
  await dors(2500);
  verifier(libre && !QUESTION.test(await ecran(nom)) && lances().length === avant, `${quoi} : aucune question, aucun serveur`, `${(await fiche(nom)).etat}, ${lances().length - avant} lancé(s)`);
};
const attendreLibre = async (nom) => { for (const fin = Date.now() + 12_000; Date.now() < fin; await dors(200)) if ((await fiche(nom)).etat === "libre" && SAISIE.test(await ecran(nom))) return true; return false; };

await b.jouer(async () => {
  fs.rmSync(RACINE, { recursive: true, force: true });
  for (const d of [DOSSIER, PROJETS]) fs.mkdirSync(d, { recursive: true });
  const script = path.join(RACINE, "faux.cjs");
  fs.writeFileSync(script, `require("fs").appendFileSync(${JSON.stringify(TEMOIN)}, process.argv[2] + "\\n");
require("readline").createInterface({ input: process.stdin }).on("line", (l) => {
  const m = JSON.parse(l);
  const result = m.method === "initialize" ? { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "faux", version: "1" } } : { tools: [] };
  if (m.id !== undefined) process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }) + "\\n");
});`);
  fs.writeFileSync(path.join(PARENT, ".mcp.json"), JSON.stringify({ mcpServers: Object.fromEntries(SERVEURS.map((n) => [n, { command: process.execPath, args: [script, n] }])) }));
  for (const p of [CHOIX, PERDU]) poser(path.join(PROJETS, p));
  for (const p of [AVANCE, NEUF]) poser(path.join(PROJETS, p), { enabledMcpjsonServers: SERVEURS });
  poser(PRINCIPAL);
  regler();

  console.log("\n1. La question, et ce que Berlioz tape pendant qu'elle est ouverte");
  await servir();
  const principal = await ouvrir({ type: "principal" });
  await accepter(principal);
  const a = await ouvrir({ type: "travail", projet: CHOIX });
  await accepter(a);
  const chezLui = path.join(PROJETS, CHOIX);
  verifier(await voit(principal, QUESTION) && await voit(a, QUESTION), "l'agent principal et un agent de travail : Claude Code demande");
  verifier(/\[✔\]faux-a.*\[✔\]faux-b/.test(await ecran(a)), "tout est coché d'avance");
  await dors(5500);
  verifier((await fiche(a)).etat === "t-attend", "l'agent attend l'utilisateur", (await fiche(a)).question);
  const refus = await f.demander("agent.ecrire", { nom: a, texte: "bonjour", entree: true }).then(() => null, (e) => e.message);
  verifier(refus && await voit(a, QUESTION, 1000), "un message n'est pas tapé dans la question", refus ?? "parti");
  await f.demander("agent.eteindre", { nom: a });
  await f.demander("agent.rallumer", { nom: a });
  verifier(await voit(a, QUESTION), "éteint puis rallumé : la question revient");
  b.service.kill("SIGTERM");
  await b.service.sorti;
  await servir();
  await f.attacher(a);
  await f.attacher(principal);
  verifier(await voit(a, QUESTION) && await voit(principal, QUESTION), "service arrêté puis revenu : la question revient");
  verifier(!lances().length && !reponse(chezLui) && !reponse(PRINCIPAL), "aucun serveur lancé, aucune réponse gardée", `${lances().length} lancé(s)`);

  console.log("\n2. La confiance que Berlioz rend à la reprise");
  // Claude Code a perdu l'accord : Berlioz l'a note, lui non.
  const perdre = async (projet) => {
    const nom = await ouvrir({ type: "travail", projet });
    await voit(nom, CONFIANCE);
    await f.demander("agent.eteindre", { nom });
    fs.writeFileSync(path.join(DOSSIER, "agents", nom, "trust.json"), JSON.stringify({ dossier: fs.realpathSync(path.join(PROJETS, projet)), depuis: new Date().toISOString() }));
    await f.demander("agent.rallumer", { nom });
    return nom;
  };
  const rendue = (nom) => b.signaux(nom).some((s) => s.signal === "confiance-rendue");
  const perdu = await perdre(PERDU);
  verifier(await voit(perdu, QUESTION) && rendue(perdu) && !lances().length, "projet ordinaire : confiance rendue, la question des serveurs reste à l'utilisateur", `${lances().length} lancé(s)`);
  const avance = await perdre(AVANCE);
  await dors(6500);
  verifier(!rendue(avance) && CONFIANCE.test(await ecran(avance)), "projet qui approuve ses serveurs d'avance : Berlioz ne rend pas la confiance");
  verifier(/trust this folder/.test((await fiche(avance)).question ?? "") && !lances().length, "l'agent le dit, et rien n'est lancé", `${(await fiche(avance)).question}, ${lances().length} lancé(s)`);
  verifier(f.evenements.some((e) => e.event === "alerte" && e.params.type === "bloque-au-depart" && e.params.agent.nom === avance), "son alerte part aux fenêtres");

  console.log("\n3. L'utilisateur choisit (témoin : les faux serveurs se lancent vraiment)");
  let avant = lances().length;
  await taper(a, "\x1b[B", "\x1b[B", "\r");
  verifier(await attendre(() => lances().length === avant + 2, 10_000), "« Enable selected » lance les deux", `${lances().length - avant} lancé(s)`);
  avant = lances().length;
  await ouvrir({ type: "travail", projet: CHOIX });
  verifier(await attendre(() => lances().length === avant + 2, 10_000), "un deuxième agent du projet lance ses deux exemplaires, sans question", `${lances().length - avant} lancé(s)`);

  console.log("\n4. Les deux serveurs refusés dans berlioz.json, le service n'est pas relancé");
  regler({ disabled_mcp_servers: SERVEURS });
  const relancer = async (nom) => { await f.demander("agent.eteindre", { nom }); const n = lances().length; await f.demander("agent.rallumer", { nom }); return n; };
  await sansServeur(principal, "l'agent principal", await relancer(principal));
  await sansServeur(a, "l'agent qui avait tout accepté, repris", await relancer(a));
  avant = lances().length;
  await sansServeur(await ouvrir({ type: "equipier", parent: a, role: "relecteur" }), "son équipier", avant);
  avant = lances().length;
  const neuf = await ouvrir({ type: "travail", projet: NEUF });
  await accepter(neuf);
  await sansServeur(neuf, "un projet neuf qui les approuve d'avance", avant);

  console.log("\n5. La liste change, puis devient illisible");
  await f.demander("agent.eteindre", { nom: perdu });
  regler({ disabled_mcp_servers: [SERVEURS[0]] });
  avant = await relancer(perdu);
  const seul = await voit(perdu, QUESTION) && await ecran(perdu);
  verifier(seul && seul.includes(SERVEURS[1]) && !seul.includes(SERVEURS[0]) && lances().length === avant, "un seul refusé : la question ne porte que sur l'autre");
  fs.writeFileSync(REGLAGES, '{ "disabled_mcp_servers": ["faux-a"');
  await sansServeur(a, "fichier abîmé, l'agent qui avait tout accepté", await relancer(a));
}, 230_000);
