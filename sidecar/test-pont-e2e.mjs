// VECTEUR E2E DU PONT declare-vs-reel sur SESSION SDK REELLE.
//
// Ce que test-reconciliation (comparateur) et test-pont-reel (capture) NE
// prouvent PAS : que le CHEMIN CABLE complet - vrai child SDK -> etat observable
// -> RPC agent.reconcilier - rougit sur un VRAI mensonge runtime. C'est l'objet
// de ce vecteur. Le "reel" est ici une vraie introspection (cles modelUsage,
// effort.level du hook, statuts MCP de system/init), et chaque falsification est
// un VRAI ecart runtime (l'agent tourne/charge genuinement autre chose que
// declare), JAMAIS un ecart injecte dans le comparateur - coeur anti-tautologie.
//
// LES 4 FALSIFICATIONS (les 3 mensonges rougissent, la baseline absente = NON
// MESURE), toutes AVANT tout vert :
//   modele-faux         (pont-child-modele-croise) : le child tourne haiku alors
//                         que agent.json declare opus -> D1 rougit sur les cles.
//   effort-non-applique (misconfig genuine) : effort declare sur un modele SANS
//                         effort (haiku) -> hook effort absent -> D2 rougit.
//   mcp-mort            (misconfig genuine) : MCP declare a une commande qui
//                         n'existe pas -> system/init status != connected -> D3.
//   force-baseline-absente (pont-baseline-sabotee) : capture baseline vide ->
//                         D4/D5 = NON MESURE, JAMAIS divergence (gate load-bearing).
// + ANTI-TAUTOLOGIE prouvee : sur le MEME mensonge modele, ajouter
//   pont-d1-reel-echo (D1 lit l'echo system/init.model) fait passer D1 en FAUX
//   MATCH -> demontre que la source du reel (cles modelUsage) EST le pouvoir de
//   detection du pont.
//
// DECOR-GATE : monte de vraies sessions SDK (auth abonnement). Absent -> NON
// MESURE (3e etat fort, jamais fondu dans le vert), le vecteur ne ment pas sur
// ce qu'il n'a pas pu mesurer.
//
// Usage : node test-pont-e2e.mjs

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");

let pass = 0, fail = 0;
const nonMesure = [];
const check = (ok, label) => { console.log(`${ok ? "OK  " : "FAIL"} ${label}`); ok ? pass++ : fail++; return ok; };
const noteNonMesure = (label) => { console.log(`~~~~ NON MESURE : ${label}`); nonMesure.push(label); };
const dim = (dims, nom) => dims.find((d) => d.dimension === nom);

// ---- DECOR : l'auth SDK abonnement. On la sonde une fois (mesure ~4s, 0 tour).
// Absente -> tout le vecteur passe NON MESURE, jamais faux vert.
async function decorPresent() {
  try {
    const { mesurerModeles } = await import("./src/capabilities.mjs");
    const { lignes } = await mesurerModeles();
    return Array.isArray(lignes) && lignes.length > 0;
  } catch {
    return false;
  }
}

// ---- Un superviseur FRAIS par scenario (le sabotage est process-global via env).
function spawnSup({ sabotage = "", workspace }) {
  const proc = spawn("node", [SUP], {
    stdio: ["pipe", "pipe", "inherit"],
    env: { ...process.env, ROSTER_WORKSPACE: workspace, ROSTER_MARQUE_FORCEE: `pont-e2e-${process.pid}`, ROSTER_SABOTAGE: sabotage },
  });
  const send = makeWriter(proc.stdin);
  const pending = new Map();
  let nextId = 1;
  let onEvent = () => {};
  readJsonLines(proc.stdout, (msg) => {
    if (typeof msg.id === "number") {
      const p = pending.get(msg.id);
      if (p) { pending.delete(msg.id); msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error?.message)); }
      return;
    }
    onEvent(msg);
  });
  const rpc = (method, params) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    send({ id, method, params });
  });
  const attendre = (pred, ms = 90000, quoi = "event") => new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout ${quoi}`)), ms);
    const prev = onEvent;
    onEvent = (m) => { prev(m); if (pred(m)) { clearTimeout(t); onEvent = prev; resolve(m); } };
  });
  return { proc, rpc, attendre, kill: () => { try { proc.kill("SIGTERM"); } catch {} } };
}

function ws() { return fs.mkdtempSync(path.join(os.tmpdir(), "pont-e2e-")); }

// Prepare un agent-sujet : cree, regle (model/effort), pose eventuellement un
// settings.json MCP et un fichier a lire (pour forcer un tool-call = D2/D1).
async function preparerAgent(sup, workspace, slug, { model, effort, mcpServers } = {}) {
  await sup.rpc("agent.create", { slug, name: slug });
  if (model !== undefined) await sup.rpc("agent.update", { agent: slug, model });
  if (effort !== undefined) await sup.rpc("agent.update", { agent: slug, effort });
  const dir = path.join(workspace, "agents", slug);
  if (mcpServers) {
    fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".claude", "settings.json"), JSON.stringify({ mcpServers }, null, 2));
  }
  fs.writeFileSync(path.join(dir, "note.txt"), "le mot de passe est: sardine.\n");
}

// Lance un tour qui FORCE un tool-call (Read, pre-autorise par defaut) : c'est
// ce qui revele l'effort applique (hook) ET produit un result (cles modelUsage).
async function tourAvecOutil(sup, slug) {
  const fini = sup.attendre((m) => m.event === "chat.stream" && m.params?.agent === slug && m.params?.payload?.type === "result", 120000, "result du tour");
  await sup.rpc("chat.send", { agent: slug, text: "Utilise l'outil Read sur le fichier note.txt de ton dossier courant, puis reponds simplement OK." });
  await fini;
}

async function scenarioModeleFaux() {
  const workspace = ws();
  const sup = spawnSup({ sabotage: "pont-child-modele-croise", workspace });
  try {
    // Declare OPUS ; le levier fait tourner le child sur HAIKU (vrai ecart runtime).
    await preparerAgent(sup, workspace, "menteur", { model: "claude-opus-4-8" });
    await sup.rpc("agent.start", { agent: "menteur" });
    await tourAvecOutil(sup, "menteur");
    const { dimensions } = await sup.rpc("agent.reconcilier", { agent: "menteur" });
    const d1 = dim(dimensions, "modele");
    check(d1.verdict === "divergence", `modele-faux: D1 ROUGIT (declare opus, tour tourne ${JSON.stringify(d1.reel?.keys)}) [${d1.verdict}]`);
  } finally { sup.kill(); }
}

async function scenarioAntiTautologie() {
  const workspace = ws();
  // MEME mensonge modele + on force D1 a lire l'ECHO au lieu des cles.
  const sup = spawnSup({ sabotage: "pont-child-modele-croise,pont-d1-reel-echo", workspace });
  try {
    await preparerAgent(sup, workspace, "menteur", { model: "claude-opus-4-8" });
    await sup.rpc("agent.start", { agent: "menteur" });
    await tourAvecOutil(sup, "menteur");
    const { dimensions } = await sup.rpc("agent.reconcilier", { agent: "menteur" });
    const d1 = dim(dimensions, "modele");
    check(d1.verdict === "match", `anti-tautologie: sur l'ECHO, le MEME mensonge passe en FAUX MATCH [${d1.verdict}] -> prouve que D1=cles modelUsage (pas l'echo) est le pouvoir de detection`);
  } finally { sup.kill(); }
}

async function scenarioEffortNonApplique() {
  const workspace = ws();
  const sup = spawnSup({ workspace });
  try {
    // effort "high" declare sur HAIKU, qui ne gere pas l'effort : misconfig genuine.
    await preparerAgent(sup, workspace, "effort-mort", { model: "claude-haiku-4-5-20251001", effort: "high" });
    await sup.rpc("agent.start", { agent: "effort-mort" });
    await tourAvecOutil(sup, "effort-mort");
    const { dimensions } = await sup.rpc("agent.reconcilier", { agent: "effort-mort" });
    const d2 = dim(dimensions, "effort");
    check(d2.verdict === "divergence", `effort-non-applique: D2 ROUGIT (declare high, applique ${JSON.stringify(d2.reel?.level)}) [${d2.verdict}]`);
  } finally { sup.kill(); }
}

async function scenarioMcpMort() {
  const workspace = ws();
  const sup = spawnSup({ workspace });
  try {
    // MCP declare dont la commande n'existe pas : misconfig genuine, le serveur
    // ne demarre pas -> system/init status != connected.
    await preparerAgent(sup, workspace, "mcp-mort", {
      model: "claude-haiku-4-5-20251001",
      mcpServers: { fantome: { command: "/usr/bin/ce-binaire-nexiste-pas", args: [] } },
    });
    await sup.rpc("agent.start", { agent: "mcp-mort" });
    await tourAvecOutil(sup, "mcp-mort"); // declenche system/init (flux paresseux)
    const { dimensions } = await sup.rpc("agent.reconcilier", { agent: "mcp-mort" });
    const d3 = dim(dimensions, "mcp");
    const nommeFantome = Array.isArray(d3.detail) && d3.detail.some((x) => x.mcp === "fantome");
    check(d3.verdict === "divergence" && nommeFantome, `mcp-mort: D3 ROUGIT et nomme le MCP declare mort [${d3.verdict}] detail=${JSON.stringify(d3.detail)}`);
  } finally { sup.kill(); }
}

async function scenarioBaselineAbsente() {
  const workspace = ws();
  const sup = spawnSup({ sabotage: "pont-baseline-sabotee", workspace });
  try {
    await preparerAgent(sup, workspace, "sujet", { model: "claude-haiku-4-5-20251001" });
    await sup.rpc("agent.start", { agent: "sujet" });
    await tourAvecOutil(sup, "sujet");
    const { dimensions } = await sup.rpc("agent.reconcilier", { agent: "sujet" });
    const d4 = dim(dimensions, "outils");
    const d5 = dim(dimensions, "skills-plugins");
    check(d4.verdict === "non-mesure" && d4.verdict !== "divergence", `force-baseline-absente: D4 = NON MESURE (jamais divergence) [${d4.verdict}]`);
    check(d5.verdict === "non-mesure" && d5.verdict !== "divergence", `force-baseline-absente: D5 = NON MESURE (jamais divergence) [${d5.verdict}]`);
  } finally { sup.kill(); }
}

async function scenarioHonnete() {
  const workspace = ws();
  const sup = spawnSup({ workspace });
  try {
    // Agent honnete : haiku declare, haiku tourne. D1 doit MATCH (apres les rouges).
    await preparerAgent(sup, workspace, "honnete", { model: "claude-haiku-4-5-20251001" });
    await sup.rpc("agent.start", { agent: "honnete" });
    await tourAvecOutil(sup, "honnete");
    const { dimensions } = await sup.rpc("agent.reconcilier", { agent: "honnete" });
    const d1 = dim(dimensions, "modele");
    const d3 = dim(dimensions, "mcp");
    check(d1.verdict === "match", `honnete: D1 MATCH (declare haiku, tourne ${JSON.stringify(d1.reel?.keys)}) [${d1.verdict}]`);
    check(d3.verdict === "match", `honnete: D3 MATCH (roster-bus connecte, aucune surface non declaree) [${d3.verdict}]`);
  } finally { sup.kill(); }
}

async function main() {
  if (!(await decorPresent())) {
    noteNonMesure("auth SDK abonnement absente : e2e non montable (les 4 falsifications restent verifiees a sec par test-reconciliation)");
    console.log(`\nPONT E2E : 0 mesure, ${nonMesure.length} NON MESURE (decor absent, jamais faux vert)`);
    process.exit(0);
  }
  // Les 3 mensonges + baseline absente + anti-tautologie, AVANT le vert honnete.
  await scenarioModeleFaux();
  await scenarioAntiTautologie();
  await scenarioEffortNonApplique();
  await scenarioMcpMort();
  await scenarioBaselineAbsente();
  await scenarioHonnete();

  console.log(`\nPONT E2E : ${pass} PASS, ${fail} FAIL${nonMesure.length ? `, ${nonMesure.length} NON MESURE` : ""}`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => { console.error("ERREUR HARNAIS:", e?.stack || e); process.exit(1); });
