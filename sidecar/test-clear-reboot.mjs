// CLEAR-REBOOT (Lot 0, commandes CC natives) — vecteur A SEC (0 SDK, 0 quota).
//
// CE QUE CE VECTEUR JUGE, sur le VRAI superviseur (enfant stub) : la primitive
// `clearAndReboot(agent)` envoie D'ABORD "/clear" a l'agent, ATTEND la
// confirmation du clear (un event `session` avec un session_id CHANGE — le signal
// mesure le 26/08, probe-clear), et SEULEMENT ENSUITE injecte le tour de reboot.
// Un reboot pousse AVANT la reinitialisation serait efface avec le fil : l'ordre
// est la garantie.
//
// CONTROLE POSITIF (discriminant) : on verifie d'abord que l'agent a bien recu le
// "/clear" ET que sa session a CHANGE — sans quoi "pas de reboot" et "rien ne
// s'est reinitialise" rendraient le meme resultat (faux vert).
//
// FALSIFICATION (regle 9) : sous ROSTER_SABOTAGE=clear-reboot-sans-clear,
// clearAndReboot saute le /clear et injecte le reboot DIRECTEMENT. Le journal n'a
// alors PAS de "/clear" avant le reboot et aucun changement de session -> C1/C3/C4
// rougissent. C'est ce que test-falsification.mjs exige : vert sans levier, rouge
// avec.
//
// Usage : node test-clear-reboot.mjs   (exit 0 = tout passe)

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const CHILD = path.join(__dirname, "test/clear-reboot-child.mjs");

let echecs = 0;
function check(cond, libelle) {
  console.log(`${cond ? "OK  " : "FAIL"} ${libelle}`);
  if (!cond) echecs++;
}

class Harness {
  constructor(ws, env = {}) {
    this.ws = ws;
    this.env = env;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, ROSTER_WORKSPACE: this.ws, ROSTER_CHILD_PATH: CHILD, ...this.env },
    });
    this.send = makeWriter(this.proc.stdin);
    readJsonLines(this.proc.stdout, (msg) => {
      if (typeof msg.id === "number") {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.ok) p.resolve(msg.result);
        else p.reject(new Error(msg.error.message));
      } else if (msg.event) {
        this.events.push(msg);
        for (const w of [...this.waiters]) {
          if (w.pred(msg)) {
            this.waiters.splice(this.waiters.indexOf(w), 1);
            clearTimeout(w.timer);
            w.resolve(msg);
          }
        }
      }
    });
    return this.waitEvent((m) => m.event === "supervisor.ready", 5000);
  }
  rpc(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }
  waitEvent(pred, ms = 5000) {
    const hit = this.events.find(pred);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout waitEvent")), ms);
      this.waiters.push({ pred, resolve, timer });
    });
  }
  async statut(slug) {
    return (await this.rpc("agent.status", { agent: slug })).status;
  }
  async attendreStatut(slug, cible, ms = 8000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if ((await this.statut(slug)) === cible) return true;
      await new Promise((r) => setTimeout(r, 100));
    }
    return false;
  }
  async stop() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.on("exit", r));
  }
}

// Journal ecrit par clear-reboot-child : ce que l'enfant a RECU (start/send), dans
// l'ordre. C'est l'ORDRE qui porte la garantie (clear AVANT reboot).
const lireJournal = (ws, slug) => {
  try {
    return fs
      .readFileSync(path.join(ws, `clear-${slug}.jsonl`), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  } catch {
    return [];
  }
};
async function attendreJournal(ws, slug, pred, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const j = lireJournal(ws, slug);
    if (pred(j)) return j;
    await new Promise((r) => setTimeout(r, 100));
  }
  return lireJournal(ws, slug);
}

const ws = fs.mkdtempSync(path.join(os.tmpdir(), "roster-clear-reboot-"));
const h = new Harness(ws, {
  // Pas de dodo automatique : deroule deterministe.
  ROSTER_IDLE_SUSPEND_MS: "3600000",
  ROSTER_IDLE_SCAN_MS: "3600000",
  ROSTER_MAX_AWAKE: "50",
  // Timeout court : sous le levier, aucune session ne change ; on ne veut pas
  // attendre 30 s le defaut.
  ROSTER_CLEAR_TIMEOUT_MS: "4000",
});
await h.start();

await h.rpc("agent.create", { slug: "cible", name: "Cible", description: "agent a clearer-rebooter" });
await h.rpc("agent.start", { agent: "cible" });
check(await h.attendreStatut("cible", "idle"), "M0 : agent demarre (session posee, statut idle)");

// APPEL de la primitive.
const res = await h.rpc("agent.clear-reboot", { agent: "cible" });

// On attend que le journal contienne un send de reboot (le dernier geste attendu).
const j = await attendreJournal(ws, "cible", (arr) =>
  arr.some((e) => e.type === "send" && /^\[REBOOT\]/.test(e.text || ""))
);
const sends = j.filter((e) => e.type === "send");
const iClear = sends.findIndex((e) => e.text === "/clear");
const iReboot = sends.findIndex((e) => /^\[REBOOT\]/.test(e.text || ""));

check(iClear !== -1, "C1 (controle positif) : l'agent a RECU '/clear'");
check(iReboot !== -1, "C2 (GARANTIE) : l'agent a RECU un tour de reboot ([REBOOT]...)");
check(
  iClear !== -1 && iReboot !== -1 && iClear < iReboot,
  "C3 (GARANTIE, ORDRE) : le '/clear' arrive AVANT le reboot (le reboot ne peut pas etre efface avec le fil)"
);
const evt = h.events.find((m) => m.event === "agent.clear-reboot" && m.params.agent === "cible");
check(
  !!evt && evt.params.clear === true && evt.params.session_avant !== evt.params.session_apres,
  "C4 (controle positif) : l'evenement dit clear=true ET la session a CHANGE (avant != apres)"
);
check(res && res.cleared === true, "C5 : la primitive rend cleared=true (clear confirme avant reboot)");

await h.stop();
fs.rmSync(ws, { recursive: true, force: true });
console.log(echecs === 0 ? "\nCLEAR-REBOOT : tout est vert" : `\nCLEAR-REBOOT : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
