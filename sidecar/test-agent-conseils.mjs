// CONSEILS DE L'INTENDANT (brique 5) - preuve positive + garde de forme.
//
// A SEC, sans session SDK. La doublure test/brouillon-child emet un brouillon-out
// avec des conseils (deux VALIDES + une entree au type HORS enum + une au texte
// VIDE) par le VRAI canal IPC. Sont exerces : le handler brouillon-out, la garde
// de forme (conseilsValides), et l'evenement transient.
//
// Garantie = PREUVE POSITIVE + TEMOIN : les conseils VALIDES arrivent a l'ecran
// (event) ; les invalides (type inconnu, texte vide) sont droppes. Informatifs,
// LECTURE SEULE : pas de falsif (rien d'actionnable/branche). Anti-degenerescence :
// on affirme un CONTENU precis + un compte exact, pas "liste non vide".
//
// Usage : node sidecar/test-agent-conseils.mjs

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
  constructor() {
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
    this.ws = fs.mkdtempSync(path.join(os.tmpdir(), "roster-conseils-"));
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, ROSTER_WORKSPACE: this.ws, ROSTER_CHILD_PATH: ENFANT },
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
      const timer = setTimeout(() => { this.waiters = this.waiters.filter((w) => w.timer !== timer); reject(new Error("evenement absent")); }, ms);
      this.waiters.push({ pred, resolve, timer });
    });
  }
  stop() {
    try { this.proc.stdin.end(); } catch { /* deja ferme */ }
    try { this.proc.kill("SIGKILL"); } catch { /* deja mort */ }
    fs.rmSync(this.ws, { recursive: true, force: true });
  }
}

console.log("\n--- Conseils de l'intendant : preuve positive + garde de forme ---");
{
  const s = new Sup();
  s.start();
  try {
    await s.rpc("agent.brouiller", { nom: "Nora", role: "Assistante", slug: "nora" });
    const ev = await s.waitEvent((m) => m.event === "intendance.brouillon");
    const conseils = ev?.params?.conseils ?? [];
    const types = conseils.map((c) => c.type);
    check(
      types.includes("conception") && types.includes("vigilance"),
      `temoin positif : les conseils VALIDES arrivent a l'ecran (${types.join(", ")})`,
    );
    check(
      !types.includes("type-inconnu"),
      "garde de forme : un conseil au type HORS enum est droppe",
    );
    check(
      !conseils.some((c) => !String(c.texte ?? "").trim()),
      "garde de forme : un conseil au texte VIDE est droppe",
    );
    check(conseils.length === 2, `exactement les 2 conseils valides passent (${conseils.length})`);
    check(
      conseils.every((c) => typeof c.type === "string" && typeof c.texte === "string" && c.texte.trim()),
      "chaque conseil transporte {type, texte} propre",
    );
  } finally {
    s.stop();
  }
}

console.log(failures === 0 ? "\nTOUT VERT" : `\n${failures} FAIL`);
process.exit(failures === 0 ? 0 : 1);
