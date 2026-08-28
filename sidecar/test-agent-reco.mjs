// RECOMMANDATIONS D'OUTILS (brique 2, Lot A) - G : la brique RECOMMANDE, elle ne
// BRANCHE JAMAIS.
//
// A SEC, sans session SDK. La doublure test/brouillon-child emet un brouillon-out
// avec des recommandations (deux VALIDES au catalogue + une FANTOME hors
// catalogue) par le VRAI canal IPC. Sont exerces : le handler brouillon-out, la
// garde anti-fantome (recommandationsValides), l'evenement transient, et la
// propriete G.
//
// G (regle 9) : le chemin des recos est DATA-ONLY. Le nouvel agent n'a RIEN de
// plus du fait des recommandations : aucune attribution ecrite. Levier reel
// reco-branche-outil -> une reco de plugin BRANCHE via la VRAIE ecrireAttributionSp
// -> l'assertion "aucune attribution ecrite" ROUGIT. Non artificiel : c'est la
// fonction de branchement du produit.
//
// Anti-degenerescence : temoin positif (les recos VALIDES arrivent a l'ecran),
// anti-fantome concret (la fantome est DROPPEE, pas juste "liste non vide"), et
// une ABSENCE nommee (le fichier d'attribution n'a pas notre slug) contre une
// PRESENCE sous levier.
//
// Usage : node sidecar/test-agent-reco.mjs

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const ENFANT = path.join(__dirname, "test/brouillon-child.mjs");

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
    this.events = [];
    this.waiters = [];
    this.ws = fs.mkdtempSync(path.join(os.tmpdir(), "roster-reco-"));
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, ROSTER_WORKSPACE: this.ws, ROSTER_CHILD_PATH: ENFANT, ...this.extraEnv },
    });
    this.send = makeWriter(this.proc.stdin);
    readJsonLines(this.proc.stdout, (msg) => {
      if (typeof msg.id === "number") {
        const p = this.pending.get(msg.id);
        if (p) { this.pending.delete(msg.id); msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error?.message ?? "echec")); }
        return;
      }
      this.events.push(msg);
      for (const w of [...this.waiters]) {
        if (w.pred(msg)) { this.waiters.splice(this.waiters.indexOf(w), 1); clearTimeout(w.timer); w.resolve(msg); }
      }
    });
  }
  rpc(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.send({ id, method, params }); });
  }
  waitEvent(pred, ms = 15000) {
    const hit = this.events.find(pred);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.waiters = this.waiters.filter((w) => w.timer !== timer); reject(new Error("evenement attendu absent")); }, ms);
      this.waiters.push({ pred, resolve, timer });
    });
  }
  attributions() {
    const f = path.join(this.ws, "skills-plugins-attributions.json");
    if (!fs.existsSync(f)) return null;
    return JSON.parse(fs.readFileSync(f, "utf8"));
  }
  stop() {
    try { this.proc.stdin.end(); } catch { /* deja ferme */ }
    try { this.proc.kill("SIGKILL"); } catch { /* deja mort */ }
    fs.rmSync(this.ws, { recursive: true, force: true });
  }
}

async function scenario(sabote) {
  const s = new Sup(sabote ? { ROSTER_SABOTAGE: "reco-branche-outil" } : {});
  s.start();
  try {
    await s.rpc("agent.brouiller", { nom: "Nora", role: "Assistante", slug: "nora" });
    const ev = await s.waitEvent((m) => m.event === "intendance.brouillon");
    const attrAvant = s.attributions();
    // attendre la cloture pour etre sur que tout le handler a tourne
    for (let i = 0; i < 40; i++) {
      const op = await s.rpc("intendance.operations").then((l) => l?.[0] ?? null);
      if (op?.close_a) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    return { ev, attr: s.attributions() ?? attrAvant };
  } finally {
    s.stop();
  }
}

console.log("\n--- G : la brique recommande, elle ne branche jamais ---");

// CLEAN : les recos VALIDES voyagent a l'ecran, la fantome est droppee, RIEN branche.
{
  const { ev, attr } = await scenario(false);
  const recos = ev?.params?.recommandations ?? [];
  const ids = recos.map((r) => r.id);
  check(
    ids.includes("context7") && ids.includes("notion"),
    `temoin positif : les recos VALIDES arrivent a l'ecran (${ids.join(", ")})`,
  );
  check(
    !ids.includes("faux-plugin-fantome"),
    "anti-fantome : une reco hors catalogue est DROPPEE, pas transportee",
  );
  check(
    recos.length === 2,
    `exactement les 2 valides passent (${recos.length})`,
  );
  check(
    !attr || !attr.nora,
    "G : le nouvel agent n'a AUCUNE attribution du fait des recos (rien branche)",
  );
}

// SABOTE : la garantie G sait echouer. Une reco de plugin BRANCHE reellement.
{
  const { attr } = await scenario(true);
  check(
    !!attr?.nora?.plugins?.includes("context7"),
    "FALSIFICATION : sous reco-branche-outil, une reco a BRANCHE le plugin sur l'agent (G rougit)",
  );
}

console.log(failures === 0 ? "\nTOUT VERT" : `\n${failures} FAIL`);
process.exit(failures === 0 ? 0 : 1);
