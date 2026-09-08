// INSTANT D'ARRET (stopped_at) - micro-lot du chantier GRAPHE (08/09).
//
// CE QUE CE VECTEUR PROTEGE. La carte d'un agent arrete affiche "ARRET HH:MM" a
// partir d'un instant d'arret REEL, jamais fabrique. La maquette de Matteo montre
// "ARRET 12:40" ; regle 13 : on ne derive PAS cette heure de l'instant ou l'ecran
// recoit le statut (elle mentirait apres un reload). Le moteur stampe l'instant a
// la SORTIE reelle du process (child exit), et agentStatus ne fait que le relire.
//
// ANTI-DEGENERE (regle 9). Le piege serait qu'agentStatus FABRIQUE stopped_at =
// maintenant : un agent arrete montrerait alors une heure... mais un agent VIVANT
// aussi. On exige donc stopped_at NUL sur un agent jamais demarre ET sur un agent
// vivant : une forme degeneree (toujours "now") rougirait sur ces deux controles.
//
// PAS D'ETAT QUI SURVIT A SON EVENEMENT. Au redemarrage, l'entree du registre est
// neuve : stopped_at redevient nul. On le verifie (un vieux stopped_at qui
// survivrait a un restart mentirait sur un agent qui tourne).
//
// FALSIFICATION (regle 9) : sous ROSTER_SABOTAGE=stopped-at-muet, le moteur ne
// stampe plus l'instant a la sortie -> stopped_at reste nul APRES un arret reel ->
// l'ecran retomberait sur "ARRET" sans heure -> le controle STOP rougit. Ca prouve
// que l'horloge porte sur une mesure reelle, pas sur l'heure de rendu.
//
// Usage : node sidecar/test-stopped-at.mjs                          (exit 0 = vert)
//         ROSTER_SABOTAGE=stopped-at-muet node sidecar/test-stopped-at.mjs  (STOP rougit)

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const CHILD = path.join(__dirname, "test/dodo-child.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-stopped-at-"));

let echecs = 0;
function check(cond, libelle) {
  console.log(`${cond ? "OK  " : "FAIL"} ${libelle}`);
  if (!cond) echecs++;
}

const estIso = (v) => typeof v === "string" && !Number.isNaN(Date.parse(v));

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
        ROSTER_IDLE_SUSPEND_MS: "3600000",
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
  status(slug) {
    return this.rpc("agent.status", { agent: slug });
  }
  async attendreStatut(slug, cible, ms = 8000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if ((await this.status(slug)).status === cible) return true;
      await new Promise((r) => setTimeout(r, 100));
    }
    return false;
  }
  async stop() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.on("exit", r));
  }
}

const h = new Harness();
await h.start();
await h.rpc("agent.create", { slug: "sujet", name: "Sujet" });

// POSITIF-1 : jamais demarre -> stopped_at NUL (agentStatus ne fabrique rien).
check((await h.status("sujet")).stopped_at == null, "CREE : un agent jamais demarre n'a pas d'instant d'arret (null, pas 'now')");

// POSITIF-2 : vivant -> stopped_at NUL (anti-degenere : jamais 'now' sur un vivant).
await h.rpc("agent.start", { agent: "sujet" });
check(await h.attendreStatut("sujet", "idle"), "POSITIF : le sujet demarre et est eveille");
check((await h.status("sujet")).stopped_at == null, "VIVANT : un agent qui tourne n'a pas d'instant d'arret (null)");

// STOP : arrete -> stopped_at = ISO valide, proche de maintenant. ROUGIT sous le levier.
const avant = Date.now();
await h.rpc("agent.stop", { agent: "sujet" });
check(await h.attendreStatut("sujet", "stopped", 5000), "STOP : le sujet est arrete");
const apres = await h.status("sujet");
check(estIso(apres.stopped_at), `STOP : l'agent arrete porte un instant d'arret REEL (stopped_at=${apres.stopped_at})`);
if (estIso(apres.stopped_at)) {
  const dt = Date.parse(apres.stopped_at);
  check(dt >= avant - 1000 && dt <= Date.now() + 1000, "STOP : l'instant d'arret est celui de la SORTIE (proche de maintenant), pas une valeur figee");
}

// RESTART : redemarre -> stopped_at RE-NUL (pas d'etat qui survit a son evenement).
await h.rpc("agent.start", { agent: "sujet" });
check(await h.attendreStatut("sujet", "idle"), "RESTART : le sujet redemarre");
check((await h.status("sujet")).stopped_at == null, "RESTART : l'instant d'arret est efface au redemarrage (ne survit pas a la relance)");

await h.stop();
fs.rmSync(WS, { recursive: true, force: true });
console.log(echecs === 0 ? "\nSTOPPED_AT : tout est vert" : `\nSTOPPED_AT : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
