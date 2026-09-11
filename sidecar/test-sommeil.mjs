// PERSISTANCE DU SOMMEIL - vecteur C3 / trou 2c (21/08).
//
// CE QUE CE VECTEUR JUGE, sur le VRAI superviseur (enfants stub, a sec, 0 SDK) :
// un agent ENDORMI se reveille sur un message entrant MEME APRES un redemarrage
// de Berlioz. Sans persistance, apres restart l'ensemble `suspendus` repart vide
// et les abonnements bus aussi : un endormi redevient indistinguable d'un agent
// arrete, son message reste en inbox et personne ne le relance.
//
// Deroule :
//   1. superviseur A : dormeur demarre, le scan l'endort -> l'etat est ecrit sur
//      disque (services/sommeil.json). CONTROLE POSITIF : le fichier le contient.
//   2. on TUE A (restart), on relance un superviseur B sur le MEME workspace.
//   3. B publie un message vers dormeur -> dormeur doit se REVEILLER (respawn).
//
// FALSIFICATION (regle 9) : sous ROSTER_SABOTAGE=sommeil-non-persiste, l'etat
// endormi n'est pas ecrit. En session A l'agent se serait reveille (suspendus
// memoire), mais apres le restart B ne sait plus qu'il dormait -> le message ne
// le reveille plus. Les deux assertions (fichier + reveil apres restart) rougissent.
//
// Usage : node test-sommeil.mjs   (exit 0 = tout passe)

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
  async stop() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.on("exit", r));
  }
}

const ws = fs.mkdtempSync(path.join(os.tmpdir(), "roster-sommeil-"));
const sommeilFile = path.join(ws, "services", "sommeil.json");
const endormisSurDisque = () => {
  try {
    return new Set(JSON.parse(fs.readFileSync(sommeilFile, "utf8")).endormis ?? []);
  } catch {
    return new Set();
  }
};

// ---- Superviseur A : endort dormeur (scan), doit persister l'etat ----
{
  const a = new Harness(ws, {
    ROSTER_CHILD_PATH: CHILD,
    ROSTER_IDLE_SUSPEND_MS: "0",
    ROSTER_IDLE_SCAN_MS: "200",
    ROSTER_MAX_AWAKE: "50",
  });
  await a.start();
  await a.rpc("agent.create", { slug: "dormeur", name: "dormeur" });
  await a.rpc("agent.create", { slug: "envoyeur", name: "envoyeur" }); // simple identite d'emetteur
  await a.rpc("agent.start", { agent: "dormeur" });
  check(await a.attendreStatut("dormeur", "idle"), "A-0 : dormeur eveille");
  const susp = await a
    .waitEvent((m) => m.event === "agent.suspendu" && m.params.agent === "dormeur", 5000)
    .catch(() => null);
  check(!!susp, "A-1 : le scan endort dormeur");
  check(endormisSurDisque().has("dormeur"), "A-2 : l'etat endormi est PERSISTE sur disque (services/sommeil.json)");
  await a.stop();
}

// ---- Superviseur B (MEME workspace) : dormeur doit se reveiller sur message ----
{
  const b = new Harness(ws, {
    ROSTER_CHILD_PATH: CHILD,
    ROSTER_IDLE_SUSPEND_MS: "3600000", // ne pas re-endormir tout de suite apres reveil
    ROSTER_IDLE_SCAN_MS: "3600000",
    ROSTER_MAX_AWAKE: "50",
  });
  await b.start();
  // dormeur n'est PAS demarre par B (registre vide au boot). Il est seulement
  // reconstruit comme endormi + reabonne. Un message doit le reveiller.
  check((await b.statut("dormeur")) === "stopped", "B-0 : au boot dormeur n'est pas encore relance (attend un message)");
  // Refonte V7, lot 1d : la fenetre qui se reconnecte apres ce restart ne recevra
  // jamais agent.suspendu. Le statut doit dire lui-meme que dormeur DORT (sa
  // raison n'est pas gardee sur disque : null). Rougit sous "sommeil-non-relu".
  const relu = (await b.rpc("agent.list", {})).find((x) => x.slug === "dormeur");
  check(
    relu?.suspendu != null && relu.suspendu.raison === null,
    `B-0bis : apres restart, agent.list relit le sommeil de dormeur (${JSON.stringify(relu?.suspendu)})`,
  );
  await b.rpc("bus.publish", {
    envelope: { from: "envoyeur", to: "dormeur", type: "info", payload: { text: "reveille-toi" } },
  });
  check(
    await b.attendreStatut("dormeur", "idle"),
    "B-1 : un message REVEILLE l'agent endormi APRES restart (respawn, pas juste en inbox)"
  );
  await b.stop();
}

fs.rmSync(ws, { recursive: true, force: true });
console.log(echecs === 0 ? "\nSOMMEIL PERSISTE : tout est vert" : `\nSOMMEIL PERSISTE : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
