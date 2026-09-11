// ENDORMIR MAINTENANT (manuel) - vecteur C4 (21/08).
//
// CE QUE CE VECTEUR PROTEGE. Le bouton "endormir" ne doit PAS faire un simple
// arret : un agent ENDORMI se reveille sur un message entrant, un agent ARRETE
// non. Toute la valeur du geste tient dans cette difference. On la mesure sur le
// vrai superviseur (enfant stub, a sec, 0 SDK).
//
// FALSIFICATION (regle 9) : sous ROSTER_SABOTAGE=endormir-fait-stop, le verbe
// fait un stop simple -> l'agent ne se reveille plus sur message -> le controle
// "endormir puis message reveille" rougit.
//
// Usage : node test-endormir.mjs   (exit 0 = tout passe)

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const CHILD = path.join(__dirname, "test/dodo-child.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-endormir-"));

let echecs = 0;
function check(cond, libelle) {
  console.log(`${cond ? "OK  " : "FAIL"} ${libelle}`);
  if (!cond) echecs++;
}

class Harness {
  constructor() {
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: {
        ...process.env,
        ROSTER_WORKSPACE: WS,
        ROSTER_CHILD_PATH: CHILD,
        ROSTER_IDLE_SUSPEND_MS: "3600000", // pas d'auto-dodo qui interfere
        ROSTER_IDLE_SCAN_MS: "3600000",
        ROSTER_MAX_AWAKE: "50",
      },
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

const endormisSurDisque = () => {
  try {
    return new Set(JSON.parse(fs.readFileSync(path.join(WS, "services", "sommeil.json"), "utf8")).endormis ?? []);
  } catch {
    return new Set();
  }
};

const h = new Harness();
await h.start();
await h.rpc("agent.create", { slug: "dormeur", name: "Dormeur" });
await h.rpc("agent.create", { slug: "envoyeur", name: "Envoyeur" }); // identite d'emetteur

// CONTROLE POSITIF : on part d'un agent VIVANT.
await h.rpc("agent.start", { agent: "dormeur" });
check(await h.attendreStatut("dormeur", "idle"), "POSITIF : dormeur demarre et est eveille");

// 1. ENDORMIR MAINTENANT.
const res = await h.rpc("agent.suspend", { agent: "dormeur" });
check(res?.suspendu === true, "ENDORMIR-1 : le verbe agent.suspend rapporte l'endormissement");
const evt = await h.waitEvent((m) => m.event === "agent.suspendu" && m.params.agent === "dormeur", 5000).catch(() => null);
check(evt?.params?.raison === "manuel", `ENDORMIR-2 : l'evenement distingue le sommeil MANUEL (raison=${evt?.params?.raison})`);
check(await h.attendreStatut("dormeur", "stopped", 5000), "ENDORMIR-3 : l'agent est bien arrete (RAM rendue)");
check(endormisSurDisque().has("dormeur"), "ENDORMIR-4 : l'etat endormi est persiste (survit a un restart)");

// 1bis. LE SOMMEIL SE RELIT (refonte V7, lot 1d). Un client arrive APRES
// l'endormissement n'a jamais recu agent.suspendu : il ne connait l'agent que par
// agent.status et agent.list. Sous "sommeil-non-relu", le champ disparait.
const lu = await h.rpc("agent.status", { agent: "dormeur" });
check(lu?.suspendu?.raison === "manuel", `ENDORMIR-5 : agent.status porte le sommeil et sa raison (${JSON.stringify(lu?.suspendu)})`);
const liste = await h.rpc("agent.list", {});
check(
  liste.find((a) => a.slug === "dormeur")?.suspendu?.raison === "manuel" &&
    liste.find((a) => a.slug === "envoyeur")?.suspendu === null,
  "ENDORMIR-6 : agent.list le porte aussi (endormi : sa raison ; jamais endormi : null, pas un champ absent)",
);

// 2. UN MESSAGE LE REVEILLE (c'est TOUTE la difference avec un arret).
await h.rpc("bus.publish", {
  envelope: { from: "envoyeur", to: "dormeur", type: "info", payload: { text: "reveille-toi" } },
});
check(
  await h.attendreStatut("dormeur", "idle", 8000),
  "REVEIL : un message REVEILLE l'agent endormi (endormi != arrete)",
);
check(
  (await h.rpc("agent.status", { agent: "dormeur" }))?.suspendu === null,
  "REVEIL-2 : reveille, l'agent ne porte plus le sommeil dans son statut",
);

// 3. Endormir un agent DEJA arrete : no-op honnete, pas un faux succes.
await h.rpc("agent.create", { slug: "inerte", name: "Inerte" });
const resInerte = await h.rpc("agent.suspend", { agent: "inerte" });
check(resInerte?.suspendu === false, "ARRETE : endormir un agent deja arrete ne pretend pas avoir agi (suspendu:false)");

await h.stop();
fs.rmSync(WS, { recursive: true, force: true });
console.log(echecs === 0 ? "\nENDORMIR : tout est vert" : `\nENDORMIR : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
