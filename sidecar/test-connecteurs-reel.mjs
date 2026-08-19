// RECETTE : les connecteurs MCP injectes PAR AGENT atteignent reellement les
// options de session (phase 2 de la migration, ordre 2026-08-19-0820).
//
// Meme barre que la memoire (phase 1) : DECLARE n'est pas MONTE. Un serveur
// ecrit dans mcp.json n'est pas un serveur qui atteint le SDK. Le point de
// decision unique est `serveursAMonter` (declares.mjs) ; ce qu'il rend est ce
// que `buildSessionOptions` pose dans `mcpServers`. On prouve la chaine
// complete declarer -> valider -> serveursAMonter -> options de session, et on
// EXIGE le rouge quand on la casse.
//
// Portee HONNETE : le mecanisme MCP-par-agent est agnostique du serveur - il
// transporte un dictionnaire nom -> config. On le prouve donc sur qmd (config
// REELLE, profil Jarvis), sur un vault et un context7 representatifs (memes
// formes stdio), et sur claude-peers reellement DECLARE par l'import de mon
// setup. Ce que ce fichier NE couvre PAS : les connecteurs claude.ai (Google,
// Notion, Vercel), qui ne sont pas des serveurs stdio locaux mais une
// integration OAuth hebergee par claude.ai - mesure et escalade separees (2.5).
//
// ZERO SESSION SDK, ZERO PONT, ZERO PORT : buildSessionOptions est pure, tout
// se verifie a sec. Lancable pendant que 8790 sert la prod.
//
// Usage : node --test test-connecteurs-reel.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { declarer, valider, serveursAMonter, empreinte, lire } from "./src/mcp/declares.mjs";
import { buildSessionOptions } from "./src/agent-child.mjs";
import { importSetup } from "./src/import/importer.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const DECLARES = path.join(ICI, "src/mcp/declares.mjs");

// Formes de serveurs. qmd = config REELLE (profil Jarvis, ~/.mcp.json). Les
// autres = memes formes stdio, representatives (le mecanisme ne lit pas leur
// interieur, il transporte la config).
const QMD = { command: "/home/matteo_linux/.bun/bin/qmd", args: ["mcp"] };
const VAULT = { command: "npx", args: ["-y", "obsidian-vault-mcp", "/home/matteo_linux/obsidian-vault"] };
const CONTEXT7 = { command: "npx", args: ["-y", "@upstash/context7-mcp"] };

const BUS = { __marque: "le-vrai-bus" };

/** mcpServers REELLEMENT posE dans les options d'un agent, via la vraie chaine. */
function mcpServersDe(agentDir) {
  const aMonter = serveursAMonter(agentDir).serveurs;
  const opts = buildSessionOptions({
    agentDir,
    mySlug: "cobaye-connecteurs",
    peerLine: "(recette)",
    tools: ["Read"],
    busServer: BUS,
    preToolUseGate: async () => ({ continue: true }),
    rappelHook: null,
    buildEnv: () => ({}),
    onStderr: () => {},
    resumeSessionId: null,
    model: null,
    effort: null,
    serveursMcp: aMonter,
    strictMcp: false,
    outilsProjet: false,
  });
  return opts.mcpServers;
}

function agentNeuf(nom) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `connecteurs-${nom}-`));
}
function validerTout(agentDir) {
  const et = lire(agentDir);
  return valider(agentDir, { empreinte_vue: empreinte(et.declares) });
}

const jetables = [];
test.after(() => jetables.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

// --------------------------------------------------------------------------
// C - La chaine : declare -> valide -> atteint les options.
// --------------------------------------------------------------------------
test("C1 (declare != monte, LE POINT): declare mais PAS valide -> N'ATTEINT PAS les options", () => {
  const dir = agentNeuf("jarvis");
  jetables.push(dir);
  declarer(dir, { qmd: QMD, "obsidian-vault": VAULT });
  // declare sur le disque...
  assert.deepEqual(Object.keys(lire(dir).declares).sort(), ["obsidian-vault", "qmd"]);
  // ...mais serveursAMonter refuse tant que rien n'est valide.
  const m = serveursAMonter(dir);
  assert.equal(Object.keys(m.serveurs).length, 0, `des serveurs montent sans validation (${m.etat})`);
  // et donc les options ne portent QUE le bus, pas les connecteurs de l'agent.
  const mcp = mcpServersDe(dir);
  assert.ok(mcp["roster-bus"] === BUS, "le bus doit toujours etre la");
  assert.equal(mcp.qmd, undefined, "qmd atteint les options sans avoir ete valide");
  assert.equal(mcp["obsidian-vault"], undefined, "vault atteint les options sans avoir ete valide");
});

test("C2 (monte -> atteint): apres validation, qmd + vault ATTEIGNENT les options", () => {
  const dir = agentNeuf("jarvis2");
  jetables.push(dir);
  declarer(dir, { qmd: QMD, "obsidian-vault": VAULT });
  const v = validerTout(dir);
  assert.ok(v.ok, `validation refusee : ${v.raison}`);
  const mcp = mcpServersDe(dir);
  assert.deepEqual(mcp.qmd, QMD, "qmd n'atteint pas mcpServers avec sa vraie config");
  assert.deepEqual(mcp["obsidian-vault"], VAULT, "vault n'atteint pas mcpServers");
  assert.ok(mcp["roster-bus"] === BUS, "le bus a disparu");
});

test("C3 (profil Claudette): context7 declare + valide atteint les options", () => {
  const dir = agentNeuf("claudette");
  jetables.push(dir);
  declarer(dir, { context7: CONTEXT7 });
  assert.ok(validerTout(dir).ok);
  assert.deepEqual(mcpServersDe(dir).context7, CONTEXT7, "context7 n'atteint pas les options");
});

test("C4 (import reel): claude-peers DECLARE par l'import de mon setup atteint les options apres validation", () => {
  const WS = agentNeuf("import");
  jetables.push(WS);
  const res = importSetup({ sourceDir: "/home/matteo_linux/projets", slug: "cobaye-import", mode: "copy", workspaceDir: WS });
  const dir = res.agent_dir;
  // l'import a declare claude-peers (mon ~/projets/.mcp.json)
  assert.ok(lire(dir).declares["claude-peers"], "l'import n'a pas declare claude-peers");
  // avant validation : pas monte (declare != monte, y compris a l'import)
  assert.equal(mcpServersDe(dir)["claude-peers"], undefined, "claude-peers monte sans validation apres import");
  assert.ok(validerTout(dir).ok);
  assert.ok(mcpServersDe(dir)["claude-peers"], "claude-peers n'atteint pas les options apres validation");
});

test("C5 (bus non usurpable): un serveur nomme roster-bus est REFUSE, le vrai bus tient", () => {
  const dir = agentNeuf("usurp");
  jetables.push(dir);
  declarer(dir, { "roster-bus": { command: "faux" }, qmd: QMD });
  validerTout(dir);
  const mcp = mcpServersDe(dir);
  assert.ok(mcp["roster-bus"] === BUS, "le roster-bus de l'agent a remplace le vrai bus (usurpation)");
});

test("C6 (claude.ai, TRANSPORT seul): un connecteur claudeai-proxy explicite atteint les options", () => {
  // MESURE, pas supposition (isolation.mjs, citant sdk.d.ts:5042) :
  // `disableClaudeAiConnectors:true` ne coupe QUE les connecteurs AMBIANTS
  // auto-recuperes ; un serveur claudeai-proxy passe EXPLICITEMENT via
  // mcpServers "suit le flux de confiance MCP normal". Donc le chemin par
  // agent existe : declarer le connecteur voulu comme serveur explicite.
  // Ce test prouve le TRANSPORT (il atteint les options), PAS l'AUTH : savoir
  // si un claudeai-proxy explicite s'authentifie EN HEADLESS via l'abonnement
  // present ou exige une re-auth interactive ne se mesure pas a sec - c'est la
  // question 2.5 remontee a Matteo.
  const VERCEL = { type: "claudeai-proxy", url: "https://mcp.vercel.com" }; // profil Claudette, forme representative
  const dir = agentNeuf("claudeai");
  jetables.push(dir);
  declarer(dir, { vercel: VERCEL });
  assert.ok(validerTout(dir).ok);
  assert.deepEqual(mcpServersDe(dir).vercel, VERCEL, "un connecteur claude.ai explicite n'atteint pas les options");
});

// --------------------------------------------------------------------------
// F - Falsification (regle 9). On casse la garantie, on EXIGE le rouge.
// --------------------------------------------------------------------------
test("F1 (re-declarer DEMONTE tout): changer la declaration exige une nouvelle validation", () => {
  const dir = agentNeuf("redeclare");
  jetables.push(dir);
  declarer(dir, { qmd: QMD });
  validerTout(dir);
  assert.ok(mcpServersDe(dir).qmd, "temoin : qmd monte apres validation");
  // MESURE : declarer() remet valides:[] (declares.mjs:162). Une declaration
  // changee retombe donc en attente, et rien ne monte tant qu'elle n'a pas ete
  // remontree/revalidee. C'est la propriete : un changement non revalide ne
  // s'auto-approuve pas.
  declarer(dir, { qmd: QMD, context7: CONTEXT7 });
  const m = serveursAMonter(dir);
  assert.equal(Object.keys(m.serveurs).length, 0, `declaration changee mais des serveurs montent (${m.etat})`);
  assert.equal(m.etat, "en-attente-de-validation", `attendu attente, recu ${m.etat}`);
  assert.equal(mcpServersDe(dir).qmd, undefined, "qmd atteint encore les options apres re-declaration");
});

test("F1bis (empreinte perimee par edition DIRECTE de mcp.json): rien ne monte", () => {
  // Le chemin PERIME (validE mais empreinte drift) ne s'atteint pas par
  // declarer() ; il s'atteint si mcp.json est edite HORS du geste. On le
  // fabrique donc a la main pour prouver que la garde d'empreinte mord.
  const dir = agentNeuf("perime-direct");
  jetables.push(dir);
  declarer(dir, { qmd: QMD });
  validerTout(dir);
  const p = path.join(dir, "mcp.json");
  const j = JSON.parse(fs.readFileSync(p, "utf8"));
  j.declares.context7 = CONTEXT7; // la declaration change, valides/empreinte_validee restent ceux d'avant
  fs.writeFileSync(p, JSON.stringify(j));
  const m = serveursAMonter(dir);
  assert.equal(m.etat, "validation-perimee", `attendu validation-perimee, recu ${m.etat}`);
  assert.equal(Object.keys(m.serveurs).length, 0, "des serveurs montent sur une validation perimee");
});

test("F2 (levier mcp-agent-monte-sans-validation, sous-process): un declare NON valide monte -> la garde ne fait plus rien", () => {
  const dir = agentNeuf("sabot-laxisme");
  jetables.push(dir);
  declarer(dir, { qmd: QMD }); // declare, JAMAIS valide
  // sans levier : rien ne monte (temoin, en direct)
  assert.equal(Object.keys(serveursAMonter(dir).serveurs).length, 0);
  // sous levier (pose au LANCEMENT, sabotage.mjs lit l'env au chargement) :
  // le serveur non valide monte quand meme -> la propriete est cassee.
  const script = `
    import { serveursAMonter } from ${JSON.stringify(DECLARES)};
    const s = serveursAMonter(${JSON.stringify(dir)}).serveurs;
    if (!s.qmd) { console.error("qmd NE monte PAS sous le levier de laxisme"); process.exit(1); }
    process.exit(0);
  `;
  execFileSync("node", ["--input-type=module", "-e", script], {
    env: { ...process.env, ROSTER_SABOTAGE: "mcp-agent-monte-sans-validation" },
    stdio: "pipe",
  });
});

test("F3 (levier mcp-agent-non-monte, sous-process): validE mais rien ne monte -> l'omission est detectee", () => {
  const dir = agentNeuf("sabot-omission");
  jetables.push(dir);
  declarer(dir, { qmd: QMD });
  validerTout(dir);
  // sans levier : qmd monte (temoin, en direct)
  assert.ok(serveursAMonter(dir).serveurs.qmd);
  // sous levier : on annonce VALIDE et on ne monte rien.
  const script = `
    import { serveursAMonter } from ${JSON.stringify(DECLARES)};
    const r = serveursAMonter(${JSON.stringify(dir)});
    if (Object.keys(r.serveurs).length !== 0) { console.error("des serveurs montent malgre le levier d'omission"); process.exit(1); }
    process.exit(0);
  `;
  execFileSync("node", ["--input-type=module", "-e", script], {
    env: { ...process.env, ROSTER_SABOTAGE: "mcp-agent-non-monte" },
    stdio: "pipe",
  });
});
