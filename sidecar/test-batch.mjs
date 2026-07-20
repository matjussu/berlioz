// Regroupement des messages au demarrage (vecteur B1).
//
// Probleme ferme ici : un agent qui redemarre apres une coupure recevait
// ses messages en attente UN PAR UN, donc un tour de session - et du quota -
// par message. Sur un canal bavard, la facture surprend et l'utilisateur
// voit son agent mouliner sur des messages deja anciens.
//
// Suite A SEC : aucune session SDK. On observe les messages IPC emis vers
// l'enfant, ce qui suffit a prouver le nombre de tours declenches.
// Usage : node test-batch.mjs

import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-batch-"));
// enfant espion : ne lance aucune session, il journalise ce qu'il recoit
const SPY = path.join(__dirname, "test/spy-child.mjs");
const SPYLOG = path.join(WS, "spy.jsonl");

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

class Sup {
  constructor() {
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: {
        ...process.env,
        ROSTER_WORKSPACE: WS,
        ROSTER_CHILD_PATH: SPY,
        ROSTER_SPY_LOG: SPYLOG,
      },
    });
    this.send = makeWriter(this.proc.stdin);
    return new Promise((resolve) => {
      readJsonLines(this.proc.stdout, (msg) => {
        if (typeof msg.id === "number") {
          const p = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.ok) p.resolve(msg.result);
          else p.reject(new Error(msg.error.message));
          return;
        }
        this.events.push(msg);
        if (msg.event === "supervisor.ready") resolve();
      });
    });
  }
  rpc(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }
  async stop() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.on("exit", r));
  }
}

const spyMessages = () => {
  if (!fs.existsSync(SPYLOG)) return [];
  return fs
    .readFileSync(SPYLOG, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .filter((m) => m.type === "bus-in");
};
const info = (to, text) => ({
  from: "main",
  to,
  type: "info",
  payload: { text },
});

let s = new Sup();
await s.start();
await s.rpc("agent.create", { slug: "dev", name: "Dev" });

// ---------- B1 : 5 messages en attente = 1 SEUL tour ----------
{
  // l'agent n'est PAS demarre : les messages s'accumulent dans son inbox
  for (let i = 1; i <= 5; i++) {
    await s.rpc("bus.publish", { envelope: info("dev", `message ${i}`) });
  }
  assert.equal(spyMessages().length, 0, "aucune injection avant demarrage");

  await s.rpc("agent.start", { agent: "dev" });
  await new Promise((r) => setTimeout(r, 600));

  const injections = spyMessages();
  check(injections.length === 1, `B1: UNE seule injection (obtenu ${injections.length})`);
  const lot = injections[0]?.envelopes ?? [];
  check(lot.length === 5, `B1: les 5 messages sont dans le lot (obtenu ${lot.length})`);
  check(
    lot.map((e) => e.payload.text).join("|") ===
      "message 1|message 2|message 3|message 4|message 5",
    "B1: ordre chronologique preserve"
  );
  // l'economie est reelle : 5 messages, 1 tour au lieu de 5
  const evt = s.events.find((e) => e.event === "bus.batched");
  check(evt?.params.count === 5, "B1: le regroupement est annonce");
  check(evt?.params.turns_saved === 4, "B1: 4 tours economises sur 5 messages");
}

// ---------- B2 : chaque message reste acke individuellement ----------
{
  const cursor = path.join(WS, "agents", "dev", "bus", "cursor.json");
  const acked = JSON.parse(fs.readFileSync(cursor, "utf8")).acked_ids ?? [];
  check(acked.length === 5, `B2: les 5 messages sont ackes (obtenu ${acked.length})`);
  // rien ne doit etre redelivre au redemarrage
  await s.stop();
  s = new Sup();
  await s.start();
  fs.writeFileSync(SPYLOG, "");
  await s.rpc("agent.start", { agent: "dev" });
  await new Promise((r) => setTimeout(r, 600));
  check(
    spyMessages().length === 0,
    "B2: aucun message deja acke n'est reinjecte au redemarrage"
  );
}

// ---------- B3 : un message isole n'est pas presente comme un lot ----------
{
  fs.writeFileSync(SPYLOG, "");
  await s.rpc("bus.publish", { envelope: info("dev", "message solitaire") });
  await new Promise((r) => setTimeout(r, 600));
  const injections = spyMessages();
  check(injections.length === 1, "B3: le message isole est injecte");
  check(injections[0].envelopes.length === 1, "B3: lot de 1");
  check(
    !s.events.some((e) => e.event === "bus.batched" && e.params.count === 1),
    "B3: pas d'annonce de regroupement pour un seul message"
  );
}

await s.stop();
fs.rmSync(WS, { recursive: true, force: true });
console.log(
  failures === 0
    ? "\nREGROUPEMENT AU DEMARRAGE : B1-B3 = PASS (a sec)"
    : `\nREGROUPEMENT : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
