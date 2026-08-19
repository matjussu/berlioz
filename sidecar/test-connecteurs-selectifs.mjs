// RECETTE : chaque agent voit EXACTEMENT ses connecteurs (2.12, ordre 0922).
//
// Exigence dure de Matteo : confidentialité + moindre privilège. Le registre
// `connecteurs-par-agent.mjs` est le point de vérité ; `garantirConnecteursSelectifs`
// écrit l'allowlist dérivée au montage. On prouve : (1) la dérivation est juste
// et défaut-deny ; (2) au montage, un agent voit ses connecteurs et PAS ceux des
// autres ; (3) notre canal (roster-bus) survit ; (4) falsification règle 9.
//
// LES TESTS À SEC (D/M/F) ne coûtent aucune session. Les tests LIVE (L) ouvrent
// une vraie session par cas (sans tour de modèle pour les statuts, un tour pour
// le bus), decor-gate NON MESURE si pas d'auth. Garde anti-blocage : timeout dur.
// LECTURE SEULE, aucun secret loggé. Usage : node --test test-connecteurs-selectifs.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { query, createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Chemins resolus relativement a CE FICHIER, jamais au process.cwd() : un test
// qui ne passe que depuis un cwd precis est un faux vert en puissance, et il
// casserait sous CI (lecon 6.18). Le sous-process de F1 importe isolation.mjs
// par ce chemin absolu.
const ICI = path.dirname(fileURLToPath(import.meta.url));
const ISOLATION = path.join(ICI, "src/mcp/isolation.mjs");

import { reglagesConnecteurs, connecteursDe, CATALOGUE } from "./src/mcp/connecteurs-par-agent.mjs";
import { garantirConnecteursSelectifs } from "./src/mcp/isolation.mjs";

// --------------------------------------------------------------------------
// D - la dérivation du registre (à sec).
// --------------------------------------------------------------------------
test("D1: claudette -> Vercel seul, ambiant ouvert, allowlist défaut-deny", () => {
  const r = reglagesConnecteurs("claudette", { serveursLocaux: ["context7"] });
  assert.equal(r.disableClaudeAiConnectors, false);
  const urls = r.allowedMcpServers.filter((e) => e.serverUrl).map((e) => e.serverUrl);
  assert.deepEqual(urls, [CATALOGUE.vercel.url], "claudette doit avoir SEULEMENT l'url Vercel");
  // ses locaux + roster-bus survivent (all-scopes)
  const noms = r.allowedMcpServers.filter((e) => e.serverName).map((e) => e.serverName);
  assert.ok(noms.includes("context7"), "le MCP local de claudette doit être dans l'allowlist");
  assert.ok(noms.includes("roster-bus"), "roster-bus doit être dans l'allowlist (ceinture-bretelles)");
  // et SURTOUT pas les connecteurs des autres
  assert.ok(!urls.includes(CATALOGUE.gmail.url), "claudette ne doit PAS avoir Gmail");
  assert.ok(!urls.includes(CATALOGUE["google-drive"].url), "claudette ne doit PAS avoir Drive");
});

test("D2: jarvis -> Drive/Agenda/Gmail/Notion, pas Vercel", () => {
  const r = reglagesConnecteurs("jarvis", { serveursLocaux: ["qmd"] });
  const urls = r.allowedMcpServers.filter((e) => e.serverUrl).map((e) => e.serverUrl).sort();
  assert.deepEqual(
    urls,
    [CATALOGUE["google-drive"].url, CATALOGUE["google-agenda"].url, CATALOGUE.gmail.url, CATALOGUE.notion.url].sort()
  );
  assert.ok(!urls.includes(CATALOGUE.vercel.url), "jarvis ne doit PAS avoir Vercel");
});

test("D3: vera (connu, aucun connecteur) et agent INCONNU -> défaut-deny total, PAS d'allowlist", () => {
  for (const slug of ["vera", "inconnu-xyz"]) {
    const r = reglagesConnecteurs(slug);
    assert.equal(r.disableClaudeAiConnectors, true, `${slug} doit rester isolé`);
    assert.equal(r.allowedMcpServers, undefined, `${slug} ne doit PAS avoir d'allowlist (couperait ses locaux)`);
  }
});

test("D4 (distinction inconnu/vide): connecteursDe rend null pour inconnu, [] pour vera", () => {
  assert.equal(connecteursDe("inconnu-xyz"), null, "un agent inconnu doit être null, pas []");
  assert.deepEqual(connecteursDe("vera"), [], "vera est connue mais sans connecteur -> []");
  assert.deepEqual(connecteursDe("claudette"), ["vercel"]);
});

// --------------------------------------------------------------------------
// M - le montage écrit le bon settings.json (à sec, fs).
// --------------------------------------------------------------------------
test("M1: garantirConnecteursSelectifs écrit l'allowlist de claudette, fusion préservée", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sel-mont-"));
  try {
    // un settings.json préexistant avec une clé qui doit SURVIVRE
    fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".claude", "settings.json"), JSON.stringify({ enabledPlugins: ["x"] }) + "\n");
    const res = garantirConnecteursSelectifs(dir, "claudette", { serveursLocaux: ["context7"] });
    assert.equal(res.etat, "pose");
    const s = JSON.parse(fs.readFileSync(path.join(dir, ".claude", "settings.json"), "utf8"));
    assert.equal(s.disableClaudeAiConnectors, false);
    assert.ok(Array.isArray(s.allowedMcpServers));
    assert.deepEqual(s.enabledPlugins, ["x"], "la fusion doit préserver les autres clés");
    // idempotence
    assert.equal(garantirConnecteursSelectifs(dir, "claudette", { serveursLocaux: ["context7"] }).etat, "deja");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("M2: un agent défaut-deny RETIRE une allowlist résiduelle d'un montage précédent", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sel-res-"));
  try {
    garantirConnecteursSelectifs(dir, "claudette", { serveursLocaux: ["context7"] }); // pose une allowlist
    garantirConnecteursSelectifs(dir, "vera"); // vera = défaut-deny
    const s = JSON.parse(fs.readFileSync(path.join(dir, ".claude", "settings.json"), "utf8"));
    assert.equal(s.disableClaudeAiConnectors, true);
    assert.equal(s.allowedMcpServers, undefined, "l'allowlist résiduelle doit disparaître");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --------------------------------------------------------------------------
// F - Falsification (règle 9), à sec.
// --------------------------------------------------------------------------
test("F1 (levier connecteurs-selectifs-absents): le montage ne fait plus rien -> détecté", { concurrency: false }, () => {
  // le levier se lit au chargement du module sabotage : sous-process.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sel-sab-"));
  try {
    const script = `
      import { garantirConnecteursSelectifs } from ${JSON.stringify(ISOLATION)};
      const r = garantirConnecteursSelectifs(${JSON.stringify(dir)}, "claudette", { serveursLocaux: [] });
      if (!r.sabote) { console.error("le levier n'a pas neutralisé le montage"); process.exit(1); }
      import fs from "node:fs"; import path from "node:path";
      if (fs.existsSync(path.join(${JSON.stringify(dir)}, ".claude", "settings.json"))) { console.error("un settings a été écrit malgré le sabotage"); process.exit(1); }
      process.exit(0);
    `;
    execFileSync("node", ["--input-type=module", "-e", script], {
      env: { ...process.env, ROSTER_SABOTAGE: "connecteurs-selectifs-absents" },
      stdio: "pipe",
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --------------------------------------------------------------------------
// L - LIVE : au montage réel, chaque agent voit EXACTEMENT ses connecteurs, et
// le bus survit. Decor-gate NON MESURE si pas d'auth.
// --------------------------------------------------------------------------
async function statutsAvecSettings(reglages, hardMs = 90000) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "sel-live-"));
  fs.mkdirSync(path.join(cwd, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(cwd, ".claude", "settings.json"), JSON.stringify(reglages) + "\n");
  let fermer;
  const jamais = new Promise((r) => (fermer = r));
  async function* vide() {
    await jamais;
  }
  const q = query({ prompt: vide(), options: { cwd } });
  const garde = new Promise((_, rej) => setTimeout(() => rej(new Error(`garde ${hardMs}`)), hardMs));
  try {
    const st = await Promise.race([q.mcpServerStatus(), garde]);
    return (st ?? []).map((s) => ({ name: s.name, type: s.config?.type }));
  } finally {
    fermer();
    try {
      await Promise.race([q.interrupt?.(), new Promise((r) => setTimeout(r, 3000))]);
    } catch {}
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}

let DECOR = null;
try {
  DECOR = await statutsAvecSettings({ disableClaudeAiConnectors: false }, 60000);
} catch {
  DECOR = null;
}
const mesurable = Array.isArray(DECOR) && DECOR.some((s) => s.type === "claudeai-proxy");

test("L1: sous l'allowlist de claudette, seul Vercel parmi les connecteurs (Gmail/Drive ABSENTS)", { skip: !mesurable }, async () => {
  const r = reglagesConnecteurs("claudette", { serveursLocaux: [] });
  const st = await statutsAvecSettings(r);
  const proxy = st.filter((s) => s.type === "claudeai-proxy");
  const noms = proxy.map((s) => s.name);
  assert.ok(noms.some((n) => n.includes("Vercel")), `Vercel absent alors qu'autorisé (vus: ${JSON.stringify(noms)})`);
  // FALSIFICATION : les connecteurs des autres sont réellement ABSENTS, pas masqués.
  assert.ok(!noms.some((n) => n.includes("Gmail")), "Gmail visible pour claudette : fuite de connecteur");
  assert.ok(!noms.some((n) => n.includes("Google Drive")), "Drive visible pour claudette : fuite");
  assert.ok(!noms.some((n) => n.includes("Notion")), "Notion visible pour claudette : fuite");
  console.log(`  L1: claudette voit ${proxy.length} connecteur(s) -> ${noms.join(", ")}`);
});

test("L2: sous l'allowlist de jarvis, Gmail/Drive présents mais PAS Vercel", { skip: !mesurable }, async () => {
  const r = reglagesConnecteurs("jarvis", { serveursLocaux: [] });
  const st = await statutsAvecSettings(r);
  const noms = st.filter((s) => s.type === "claudeai-proxy").map((s) => s.name);
  assert.ok(noms.some((n) => n.includes("Gmail")), "Gmail absent pour jarvis alors qu'autorisé");
  assert.ok(!noms.some((n) => n.includes("Vercel")), "Vercel visible pour jarvis : fuite de connecteur");
  console.log(`  L2: jarvis voit -> ${noms.join(", ")}`);
});

test("L3 (bus survit): sous l'allowlist de claudette, roster-bus reste dans les outils", { skip: !mesurable }, async () => {
  const r = reglagesConnecteurs("claudette", { serveursLocaux: [] });
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "sel-bus-"));
  fs.mkdirSync(path.join(cwd, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(cwd, ".claude", "settings.json"), JSON.stringify(r) + "\n");
  const bus = createSdkMcpServer({ name: "roster-bus", version: "0", tools: [tool("ping", "p", {}, async () => ({ content: [{ type: "text", text: "pong" }] }))] });
  async function* prompt() {
    yield { type: "user", message: { role: "user", content: "ok" } };
  }
  const q = query({ prompt: prompt(), options: { cwd, mcpServers: { "roster-bus": bus }, maxTurns: 1 } });
  const garde = new Promise((_, rej) => setTimeout(() => rej(new Error("no-init")), 60000));
  try {
    const init = await Promise.race([
      (async () => {
        for await (const m of q) if (m.type === "system" && m.subtype === "init") return m;
      })(),
      garde,
    ]);
    assert.ok((init.tools || []).some((t) => t.includes("roster-bus")), "roster-bus coupé par l'allowlist : NOTRE CANAL EST TOMBÉ");
    console.log("  L3: bus présent sous l'allowlist de claudette (canal préservé).");
  } finally {
    try {
      await Promise.race([q.interrupt?.(), new Promise((r) => setTimeout(r, 3000))]);
    } catch {}
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
