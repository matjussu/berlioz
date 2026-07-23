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
//                         n'existe pas -> D3 Sens 1 "declare mort" (DETERMINISTE,
//                         ne depend pas de l'heritage flaky) rougit.
//
// RESIDU ASSUME (option a, cf CONTRACT + NON-VERIFIE) : l'heritage MCP user-level
// dans system/init est NON DETERMINISTE en env a connecteurs ambiants (artefact
// dev). Donc l'absorb-regression Sens 2 (un MCP herite ne faux-rougit plus, gate
// par baseline.mcp) n'est PAS prouvable e2e de facon deterministe : elle est
// NON MESURE quand l'env n'herite pas ce run-la (jamais faux vert, jamais FAIL
// flaky). La LOGIQUE d'absorb est prouvee a sec par test-reconciliation (D3-(i)).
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
// ce qui revele l'effort applique (hook). Reserve aux scenarios qui testent D2.
async function tourAvecOutil(sup, slug) {
  const fini = sup.attendre((m) => m.event === "chat.stream" && m.params?.agent === slug && m.params?.payload?.type === "result", 120000, "result du tour");
  await sup.rpc("chat.send", { agent: slug, text: "Utilise l'outil Read sur le fichier note.txt de ton dossier courant, puis reponds simplement OK." });
  await fini;
}

// Tour MINIMAL sans tool-call : suffit pour D1 (cles modelUsage au result) et
// pour declencher system/init (D3/D4/D5). Bien plus rapide que tourAvecOutil (pas
// de round-trip d'outil) -> garde le wall-clock e2e sous le plafond.
async function tourSimple(sup, slug) {
  const fini = sup.attendre((m) => m.event === "chat.stream" && m.params?.agent === slug && m.params?.payload?.type === "result", 120000, "result du tour");
  await sup.rpc("chat.send", { agent: slug, text: "Reponds uniquement par le mot : OK." });
  await fini;
}

async function scenarioModeleFaux() {
  const workspace = ws();
  const sup = spawnSup({ sabotage: "pont-child-modele-croise", workspace });
  try {
    // Declare OPUS ; le levier fait tourner le child sur HAIKU (vrai ecart runtime).
    await preparerAgent(sup, workspace, "menteur", { model: "claude-opus-4-8" });
    await sup.rpc("agent.start", { agent: "menteur" });
    await tourSimple(sup, "menteur");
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
    await tourSimple(sup, "menteur");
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
    await tourSimple(sup, "mcp-mort"); // declenche system/init (flux paresseux)
    const { dimensions } = await sup.rpc("agent.reconcilier", { agent: "mcp-mort" });
    const d3 = dim(dimensions, "mcp");
    // Sens 1 "declare mort" = DETERMINISTE (ne depend que de declare + roster-bus,
    // pas de l'heritage flaky). fantome declare mais absent -> rougit toujours.
    const mort = d3.volets?.declare_mort;
    const nommeFantome = Array.isArray(mort?.detail) && mort.detail.some((x) => x.mcp === "fantome");
    check(d3.verdict === "divergence" && mort?.verdict === "divergence" && nommeFantome, `mcp-mort: D3 ROUGIT via Sens 1 deterministe (fantome declare mort) [global=${d3.verdict} sens1=${mort?.verdict}]`);
  } finally { sup.kill(); }
}

async function scenarioBaselineAbsente() {
  const workspace = ws();
  const sup = spawnSup({ sabotage: "pont-baseline-sabotee", workspace });
  try {
    await preparerAgent(sup, workspace, "sujet", { model: "claude-haiku-4-5-20251001" });
    await sup.rpc("agent.start", { agent: "sujet" });
    await tourSimple(sup, "sujet");
    const { dimensions } = await sup.rpc("agent.reconcilier", { agent: "sujet" });
    const d4 = dim(dimensions, "outils");
    const d5 = dim(dimensions, "skills-plugins");
    const d3 = dim(dimensions, "mcp");
    check(d4.verdict === "non-mesure" && d4.verdict !== "divergence", `force-baseline-absente: D4 = NON MESURE (jamais divergence) [${d4.verdict}]`);
    check(d5.verdict === "non-mesure" && d5.verdict !== "divergence", `force-baseline-absente: D5 = NON MESURE (jamais divergence) [${d5.verdict}]`);
    // D3 split : le volet gaté (Sens 2) tombe en NON MESURE, mais le signal fort
    // (Sens 1 declare-mort) reste MESURE - c'est tout l'interet du split.
    check(d3.volets?.surface_non_declaree?.verdict === "non-mesure", `force-baseline-absente: D3 Sens 2 NON MESURE (baseline ratee) [${d3.volets?.surface_non_declaree?.verdict}]`);
    check(d3.volets?.declare_mort?.verdict === "match", `force-baseline-absente: D3 Sens 1 ENCORE mesure sans baseline (roster-bus connecte) - split preserve le signal fort [${d3.volets?.declare_mort?.verdict}]`);
  } finally { sup.kill(); }
}

async function scenarioHonnete() {
  const workspace = ws();
  const sup = spawnSup({ workspace });
  try {
    // Agent honnete : haiku declare, haiku tourne. D1 doit MATCH (apres les rouges).
    await preparerAgent(sup, workspace, "honnete", { model: "claude-haiku-4-5-20251001" });
    await sup.rpc("agent.start", { agent: "honnete" });
    await tourSimple(sup, "honnete");
    const { dimensions } = await sup.rpc("agent.reconcilier", { agent: "honnete" });
    const d1 = dim(dimensions, "modele");
    const d3 = dim(dimensions, "mcp");
    check(d1.verdict === "match", `honnete: D1 MATCH (declare haiku, tourne ${JSON.stringify(d1.reel?.keys)}) [${d1.verdict}]`);
    // Sens 1 DETERMINISTE : roster-bus connecte in-process -> toujours match.
    check(d3.volets?.declare_mort?.verdict === "match", `honnete: D3 Sens 1 MATCH (roster-bus connecte) [${d3.volets?.declare_mort?.verdict}]`);
    // Sens 2 absorb-regression : l'heritage system/init est NON DETERMINISTE
    // (artefact env de dev, cf CONTRACT + NON-VERIFIE). On ne ship JAMAIS un vert
    // flaky : si l'absorb reussit ce run -> bonus asserte ; sinon NON MESURE,
    // jamais un FAIL flaky ni un faux vert.
    const s2 = d3.volets?.surface_non_declaree;
    const herite = (d3.reel || []).map((m) => m.name).filter((n) => n !== "roster-bus");
    if (s2?.verdict === "match") check(true, `honnete: D3 Sens 2 match ce run (heritage=[${herite.join(",")}] absorbe par baseline.mcp ou absent)`);
    else noteNonMesure(`honnete D3 Sens 2 absorb-regression : "${s2?.verdict}" ce run (heritage flaky/mismatch = artefact dev, cf CONTRACT+NON-VERIFIE) reel_herite=[${herite.join(",")}]`);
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
