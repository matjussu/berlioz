// CREATION D'AGENT AVEC FICHE COMPLETE (brique 1, Lot B) - G2 + persistance.
//
// A SEC, sans session SDK. On appelle agent.create par le VRAI canal RPC du
// superviseur et on lit ce qui atterrit sur disque. agent.create ne demarre pas
// l'agent : aucune session, aucun quota.
//
// G2 - L'AGENT PORTE LE CLAUDE.md RELU, PAS LE TEMPLATE.
//   Propriete : agents/<slug>/CLAUDE.md == le texte que l'utilisateur a valide
//   (ici une sentinelle unique), et surtout PAS le template pauvre.
//   Levier creation-ignore-claude-md : sous sabotage, agent.create retombe sur le
//   template -> l'assertion "contient la sentinelle" ROUGIT (la garantie sait
//   echouer, regle 9). Anti-degenerescence : on teste un CONTENU precis (la
//   sentinelle) ET la NON-egalite au template, pas "non vide" (le template est
//   aussi non vide).
//
// FICHE (model + effort + allowed_tools) : verification en VERITE-TERRAIN. On lit
// agent.json et on exige les valeurs POSEES, pas les defauts. Le test lit le
// vrai fichier : si le code ne persistait pas, le champ manquerait et l'assertion
// rougirait - c'est la structure qui la ferme, pas un levier artificiel.
//
// Usage : node sidecar/test-agent-creation-fiche.mjs

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const SENTINELLE = "SENTINELLE-RELU-Q9X";
const TEMPLATE_MARQUEUR = "Roster POC"; // present dans le template pauvre, absent du relu

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
  return ok;
};

class Sup {
  constructor(env = {}) {
    this.extraEnv = env;
    this.nextId = 1;
    this.pending = new Map();
    this.ws = fs.mkdtempSync(path.join(os.tmpdir(), "roster-fiche-"));
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, ROSTER_WORKSPACE: this.ws, ...this.extraEnv },
    });
    this.send = makeWriter(this.proc.stdin);
    readJsonLines(this.proc.stdout, (msg) => {
      if (typeof msg.id !== "number") return;
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error?.message ?? "echec"));
    });
  }
  rpc(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }
  agentJson(slug) {
    return JSON.parse(fs.readFileSync(path.join(this.ws, "agents", slug, "agent.json"), "utf8"));
  }
  claudeMd(slug) {
    return fs.readFileSync(path.join(this.ws, "agents", slug, "CLAUDE.md"), "utf8");
  }
  stop() {
    try { this.proc.stdin.end(); } catch { /* deja ferme */ }
    try { this.proc.kill("SIGKILL"); } catch { /* deja mort */ }
    fs.rmSync(this.ws, { recursive: true, force: true });
  }
}

const RELU = `# Nora\n\n${SENTINELLE}\n\nTu assistes sur les taches decrites, sans en inventer.\n`;
const OUTILS_COMPLET = ["Read", "Glob", "Grep", "Edit", "Write", "Bash", "Task", "WebSearch", "WebFetch"];

console.log("\n--- G2 : l'agent porte le CLAUDE.md relu, pas le template ---");

// CLEAN : l'agent porte le relu, la fiche est celle qu'on a posee.
{
  const s = new Sup();
  s.start();
  try {
    await s.rpc("agent.create", {
      slug: "nora",
      name: "Nora",
      description: "Assistante d'ingenierie",
      claude_md: RELU,
      model: "claude-opus-4-8",
      effort: "high",
      allowed_tools: OUTILS_COMPLET,
    });
    const md = s.claudeMd("nora");
    const meta = s.agentJson("nora");
    check(md.includes(SENTINELLE), "G2 : le CLAUDE.md de l'agent contient le texte RELU (sentinelle)");
    check(
      !md.includes(TEMPLATE_MARQUEUR),
      "G2 : le CLAUDE.md n'est PAS le template pauvre (pas de marqueur 'Roster POC')",
    );
    check(meta.model === "claude-opus-4-8", `fiche : model persiste (lu : ${meta.model})`);
    check(meta.effort === "high", `fiche : effort persiste (lu : ${meta.effort})`);
    check(
      JSON.stringify(meta.allowed_tools) === JSON.stringify(OUTILS_COMPLET),
      "fiche : allowed_tools complet persiste (pas le defaut [Read,Glob,Grep])",
    );
  } finally {
    s.stop();
  }
}

// SABOTE : la garantie G2 sait echouer. agent.create ignore le relu -> template.
{
  const s = new Sup({ ROSTER_SABOTAGE: "creation-ignore-claude-md" });
  s.start();
  try {
    await s.rpc("agent.create", { slug: "nora", name: "Nora", claude_md: RELU });
    const md = s.claudeMd("nora");
    check(
      !md.includes(SENTINELLE) && md.includes(TEMPLATE_MARQUEUR),
      "FALSIFICATION : sous creation-ignore-claude-md, l'agent porte le TEMPLATE, pas le relu (G2 rougit)",
    );
  } finally {
    s.stop();
  }
}

console.log("\n--- Garde : un effort invalide est refuse a la creation ---");
{
  const s = new Sup();
  s.start();
  try {
    let rejete = false;
    await s
      .rpc("agent.create", { slug: "bad", name: "Bad", effort: "turbo" })
      .catch(() => { rejete = true; });
    check(rejete, "un effort hors EFFORTS (turbo) est refuse par agent.create");
    check(
      !fs.existsSync(path.join(s.ws, "agents", "bad")),
      "aucun agent n'est cree quand la fiche est invalide (refus avant ecriture)",
    );
  } finally {
    s.stop();
  }
}

console.log(failures === 0 ? "\nTOUT VERT" : `\n${failures} FAIL`);
process.exit(failures === 0 ? 0 : 1);
