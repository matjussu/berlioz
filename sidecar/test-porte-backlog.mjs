// LA PORTE DE L'INSTANTANE DE BACKLOG - vecteur du Lot A (2026-08-26).
//
// CE QUE CE VECTEUR JUGE. Le planning derive une projection du backlog des
// agents. Un agent heberge pousse son instantane par une porte NOMMEE
// (`backlog_push` -> IPC `backlog-out`), distincte du bus des ordres, et le
// moteur n'en tient pas une seconde copie. Trois proprietes, sur le VRAI chemin
// IPC (backlog-child.mjs), pas par assertion de code :
//   1. la porte existe et fonctionne : ce qu'un agent pousse ARRIVE dans la
//      projection (planning.projection).
//   2. l'agent est IMPOSE par le canal : le champ `agent` pirate du message
//      n'est jamais lu (jumeau du `from` du bus et du demandeur d'arbitrage).
//   3. temoin negatif : un agent qui n'a jamais pousse est ABSENT de la
//      projection (une projection qui rendrait tout le monde passerait 1 et 2).
//
// Usage : node test-porte-backlog.mjs   (exit 0 = tout passe)

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-porte-backlog-"));

let echecs = 0;
function check(cond, libelle) {
  if (cond) console.log(`OK   ${libelle}`);
  else {
    echecs++;
    console.log(`FAIL ${libelle}`);
  }
}

class Harness {
  constructor(env = {}) {
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
    this.env = env;
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, ROSTER_WORKSPACE: WS, ...this.env },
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
  async stop() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.on("exit", r));
  }
}

const h = new Harness({ ROSTER_CHILD_PATH: path.join(__dirname, "test/backlog-child.mjs") });
await h.start();
await h.rpc("agent.create", { slug: "claudette", name: "Claudette" });
await h.rpc("agent.create", { slug: "jarvis", name: "Jarvis" });

// claudette demarre : son enfant pousse son instantane sur `start`.
await h.rpc("agent.start", { agent: "claudette" });
const ev = await h
  .waitEvent((m) => m.event === "planning.instantane" && m.params?.agent === "claudette", 8000)
  .catch(() => null);
check(!!ev, "PORTE-1 : pousser un instantane emet planning.instantane pour l'agent");

const projection = await h.rpc("planning.projection");
const ligne = projection.find((l) => l.agent === "claudette");
check(!!ligne, "PORTE-2 : l'agent qui a pousse apparait dans planning.projection");
check(ligne?.cartes?.length === 2, "PORTE-3 : ses deux cartes sont projetees");
check(
  ligne?.cartes?.some((c) => c.ref === "planning-refonte") &&
    ligne?.cartes?.some((c) => c.ref === "lot-a-socle"),
  "PORTE-4 : les cartes portent les refs poussees"
);

// PROPRIETE 2 - l'agent est impose par le canal, jamais lu du message.
check(
  !projection.some((l) => l.agent === "jarvis"),
  "AGENT-IMPOSE : le champ agent pirate du message n'est pas lu (pas de ligne jarvis)"
);

// TEMOIN NEGATIF - un agent cree mais qui n'a jamais pousse est absent.
check(
  !projection.some((l) => l.agent === "jarvis"),
  "ABSENT : un agent qui n'a jamais pousse n'apparait pas dans la projection"
);

await h.stop();
fs.rmSync(WS, { recursive: true, force: true });
console.log(echecs === 0 ? "\nPORTE BACKLOG : tout est vert" : `\nPORTE BACKLOG : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
