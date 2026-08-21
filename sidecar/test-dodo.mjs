// DODO TEMPOREL + PLAFOND DE COMPTE + FILE - vecteur C3 (21/08).
//
// CE QUE CE VECTEUR JUGE, sur le VRAI superviseur (enfants stub, a sec, 0 SDK) :
//   1. PLAFOND : jamais plus de MAX_AWAKE agents eveilles. Un agent de plus au
//      plafond part en FILE (queued), pas de crash ; il demarre quand un slot se
//      libere (drain). Controle POSITIF d'abord (le systeme sait demarrer).
//   2. DODO : un scan periodique endort un agent idle au-dela du seuil MEME sans
//      pression RAM (additif au filet RAM).
//
// FALSIFICATION (regle 9) : sous ROSTER_SABOTAGE=cap-ignore, le plafond n'est
// plus applique -> le 3e agent demarre au lieu d'aller en file -> l'assertion
// "jamais plus de MAX_AWAKE eveilles" rougit. La suite test-falsification.mjs
// exige ce rougissement.
//
// Usage : node test-dodo.mjs   (exit 0 = tout passe)

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const CHILD = path.join(__dirname, "test/dodo-child.mjs");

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
      env: { ...process.env, ROSTER_WORKSPACE: this.ws, ...this.env },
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
  async nbEveilles(slugs) {
    let n = 0;
    for (const s of slugs) if ((await this.statut(s)) !== "stopped") n++;
    return n;
  }
  async stop() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.on("exit", r));
  }
}

// ---------------------------------------------------------------------------
// 1. PLAFOND DE COMPTE + FILE. MAX_AWAKE=2, pas d'auto-dodo (seuil + scan tres
//    hauts) pour maitriser l'ensemble des eveilles.
// ---------------------------------------------------------------------------
{
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "roster-dodo-cap-"));
  const h = new Harness(ws, {
    ROSTER_CHILD_PATH: CHILD,
    ROSTER_MAX_AWAKE: "2",
    ROSTER_IDLE_SUSPEND_MS: "3600000",
    ROSTER_IDLE_SCAN_MS: "3600000",
  });
  await h.start();
  for (const s of ["a1", "a2", "a3"]) await h.rpc("agent.create", { slug: s, name: s });

  // CONTROLE POSITIF : le systeme sait demarrer des agents.
  await h.rpc("agent.start", { agent: "a1" });
  check(await h.attendreStatut("a1", "idle"), "POSITIF-1 : a1 demarre et devient eveille");
  await h.rpc("agent.start", { agent: "a2" });
  check(await h.attendreStatut("a2", "idle"), "POSITIF-2 : a2 demarre (2 eveilles = plafond)");

  // a3 au plafond -> FILE (pas de crash).
  const res = await h.rpc("agent.start", { agent: "a3" });
  check(res?.queued === true, "PLAFOND-1 : au plafond, le 3e agent part en FILE (queued), pas de crash");
  check((await h.statut("a3")) === "stopped", "PLAFOND-2 : l'agent en file n'est PAS eveille");
  check((await h.nbEveilles(["a1", "a2", "a3"])) === 2, "PLAFOND-3 : jamais plus de MAX_AWAKE (2) eveilles");

  // DRAIN : liberer un slot -> a3 demarre tout seul.
  await h.rpc("agent.stop", { agent: "a1" });
  check(await h.attendreStatut("a1", "stopped"), "DRAIN-0 : a1 arrete (slot libere)");
  check(await h.attendreStatut("a3", "idle"), "DRAIN-1 : le slot libere fait demarrer l'agent en file (a3)");
  check((await h.nbEveilles(["a1", "a2", "a3"])) === 2, "DRAIN-2 : toujours <= MAX_AWAKE apres drain");

  await h.stop();
  fs.rmSync(ws, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// 2. DODO TEMPOREL : le scan periodique endort un agent idle SANS pression RAM.
//    Seuil 0 (tout idle qualifie), scan 200ms, plafond large.
// ---------------------------------------------------------------------------
{
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "roster-dodo-scan-"));
  const h = new Harness(ws, {
    ROSTER_CHILD_PATH: CHILD,
    ROSTER_IDLE_SUSPEND_MS: "0",
    ROSTER_IDLE_SCAN_MS: "200",
    ROSTER_MAX_AWAKE: "50",
  });
  await h.start();
  await h.rpc("agent.create", { slug: "veilleur", name: "veilleur" });
  await h.rpc("agent.start", { agent: "veilleur" });
  check(await h.attendreStatut("veilleur", "idle"), "DODO-0 : veilleur eveille");
  const susp = await h
    .waitEvent((m) => m.event === "agent.suspendu" && m.params.agent === "veilleur", 5000)
    .catch(() => null);
  check(!!susp, "DODO-1 : le scan periodique endort un agent idle au-dela du seuil, sans pression RAM");
  await h.stop();
  fs.rmSync(ws, { recursive: true, force: true });
}

console.log(echecs === 0 ? "\nDODO/PLAFOND : tout est vert" : `\nDODO/PLAFOND : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
