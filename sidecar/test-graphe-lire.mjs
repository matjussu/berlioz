// RPC graphe.lire - vecteur de CABLAGE (lot 2 GRAPHE, 08/09).
//
// CE QUE CE VECTEUR PROTEGE. La page GRAPHE lit TOUTES les aretes en un seul
// appel (source unique : lireGraphe rend la forme canonique dedupee). Un verbe
// peut etre enregistre et rendre la mauvaise forme en silence - on prouve donc
// que graphe.lire reflete le VRAI graphe : deny-by-default a vide, et l'arete
// qu'agent.pairs vient de poser (une seule ecriture, derivee des deux cotes).
//
// Usage : node sidecar/test-graphe-lire.mjs   (exit 0 = vert)

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const CHILD = path.join(__dirname, "test/dodo-child.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-graphe-lire-"));

let echecs = 0;
const check = (cond, libelle) => {
  console.log(`${cond ? "OK  " : "FAIL"} ${libelle}`);
  if (!cond) echecs++;
};

class Harness {
  constructor() {
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_CHILD_PATH: CHILD },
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
      }
    });
    return new Promise((resolve) => {
      const t = setInterval(() => {
        if (this.events.some((m) => m.event === "supervisor.ready")) {
          clearInterval(t);
          resolve();
        }
      }, 30);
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

const h = new Harness();
await h.start();

// DENY-BY-DEFAULT : un graphe vide n'ouvre personne, et graphe.lire le rend tel.
const vide = await h.rpc("graphe.lire", {});
check(Array.isArray(vide?.aretes) && vide.aretes.length === 0, `deny-by-default : graphe vide -> aretes:[] (recu ${JSON.stringify(vide)})`);

// Une arete posee par agent.pairs (source unique) est lue par graphe.lire.
await h.rpc("agent.create", { slug: "jarvis", name: "Jarvis" });
await h.rpc("agent.create", { slug: "claudette", name: "Claudette" });
await h.rpc("agent.pairs", { agent: "claudette", pairs: ["jarvis"] });

const g = await h.rpc("graphe.lire", {});
check(g?.aretes?.length === 1, `graphe.lire rend l'arete posee (${JSON.stringify(g?.aretes)})`);
// Forme CANONIQUE (paire triee) : {jarvis,claudette} -> ["claudette","jarvis"].
check(
  Array.isArray(g?.aretes?.[0]) && g.aretes[0][0] === "claudette" && g.aretes[0][1] === "jarvis",
  "graphe.lire rend la forme canonique (paire triee), pas deux orientations",
);

// L'arete se lit DES DEUX COTES depuis la meme et unique ecriture (pas de 2e write).
const pj = await h.rpc("agent.pairs.lire", { agent: "jarvis" });
check(pj?.pairs?.includes("claudette"), "l'arete est derivee cote jarvis sans 2e ecriture (source unique)");

await h.stop();
fs.rmSync(WS, { recursive: true, force: true });
console.log(echecs === 0 ? "\nGRAPHE.LIRE : tout est vert" : `\nGRAPHE.LIRE : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
