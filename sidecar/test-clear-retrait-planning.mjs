// LE RETRAIT DES CARTES AU /clear - vecteur du Lot B (2026-08-26).
//
// CE QUE CE VECTEUR JUGE. /clear vide le fil d'un agent : son backlog pousse est
// perime (il re-poussera a son reboot). Au CHANGEMENT DE SESSION_ID - le temoin
// mesure du /clear, qui fire pour TOUTE source, y compris un /clear manuel - le
// moteur invalide la projection de CET agent et reinitialise son plan observe
// (gap B2), et de LUI SEUL.
//
// LE TEMOIN POSITIF EST OBLIGATOIRE, dans le meme run. "efface bien" (l'agent
// cleared perd ses cartes) et "tableau mort" (tout le monde perd les siennes)
// rendent le meme vert si l'on ne verifie que le premier. Un second agent, NON
// cleared, doit garder ses cartes intactes - c'est ce que le levier
// planning-clear-efface-tout fait rougir.
//
// Le declencheur est un marqueur NEUTRE (SIMULER_CLEAR), pas la primitive
// clear-reboot : on juge la reaction au sid change lui-meme.
//
// Usage : node test-clear-retrait-planning.mjs   (exit 0 = tout passe)

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-clear-retrait-"));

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
  waitEvent(pred, ms = 8000) {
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

const h = new Harness({ ROSTER_CHILD_PATH: path.join(__dirname, "test/backlog-clear-child.mjs") });
await h.start();
await h.rpc("agent.create", { slug: "a1", name: "Agent Un" });
await h.rpc("agent.create", { slug: "a2", name: "Agent Deux" });

// Les deux demarrent : chaque enfant pousse son backlog + etablit son plan.
await h.rpc("agent.start", { agent: "a1" });
await h.rpc("agent.start", { agent: "a2" });
await h.waitEvent((m) => m.event === "planning.instantane" && m.params?.agent === "a1");
await h.waitEvent((m) => m.event === "planning.instantane" && m.params?.agent === "a2");
// Le plan de a1 est etabli (TodoWrite via le flux).
await h.waitEvent(
  (m) => m.event === "agent.observed" && m.params?.agent === "a1" && m.params?.state?.plan != null
);

// CONTROLE POSITIF - avant le clear, les deux ont leurs cartes.
let projection = await h.rpc("planning.projection");
check(
  projection.find((l) => l.agent === "a1")?.cartes?.length === 2,
  "AVANT-1 : a1 a ses deux cartes"
);
check(
  projection.find((l) => l.agent === "a2")?.cartes?.length === 2,
  "AVANT-2 : a2 a ses deux cartes"
);

// /clear sur a1 SEULEMENT : marqueur neutre -> l'enfant change de session_id.
await h.rpc("chat.send", { agent: "a1", text: "SIMULER_CLEAR" });
await h.waitEvent((m) => m.event === "planning.retrait" && m.params?.agent === "a1");

// APRES : a1 est retire, a2 est INTACT (temoin positif obligatoire).
projection = await h.rpc("planning.projection");
check(
  !projection.some((l) => l.agent === "a1"),
  "RETRAIT : les cartes de a1 (cleared) disparaissent de la projection"
);
check(
  projection.find((l) => l.agent === "a2")?.cartes?.length === 2,
  "TEMOIN-POSITIF : a2 (non cleared) garde ses cartes intactes"
);

// B2 : le plan observe de a1 est reinitialise au changement de session.
const apres = await h.waitEvent(
  (m) => m.event === "agent.observed" && m.params?.agent === "a1" && m.params?.state?.plan == null
);
check(!!apres, "B2 : le plan observe de a1 est reinitialise au /clear (plan -> null)");

await h.stop();
fs.rmSync(WS, { recursive: true, force: true });
console.log(echecs === 0 ? "\nRETRAIT AU CLEAR : tout est vert" : `\nRETRAIT AU CLEAR : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
