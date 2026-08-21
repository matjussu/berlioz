// ANNUAIRE SCOPE - vecteur C2 (21/08).
//
// CE QUE CE VECTEUR JUGE, sur le VRAI message `start` du superviseur (capture par
// un enfant stub, a sec, 0 session SDK) :
//   1. CONTROLE POSITIF, en premier : l'annuaire d'un agent CONTIENT son pair
//      autorise (arete du graphe), avec le ROLE de ce pair (= sa description).
//   2. SCOPING : l'annuaire NE contient PAS un agent hors des aretes de l'agent.
//   3. DENY-BY-DEFAULT : un agent sans arete recoit un annuaire VIDE.
//
// Le controle positif passe d'abord : un superviseur qui rendrait un annuaire
// vide pour TOUT le monde passerait les points 2 et 3 sans rien prouver
// (feedback_negative_conclusion_needs_positive_control).
//
// FALSIFICATION (regle 9) : sous ROSTER_SABOTAGE=annuaire-non-scope, le
// superviseur retombe a "tous les agents". Les points 2 et 3 deviennent faux
// (l'agent voit le tiers, l'isole n'est plus vide) -> le run rougit. La suite
// test-falsification.mjs exige ce rougissement.
//
// Ce vecteur mesure la CONNAISSANCE (l'annuaire), pas la frontiere : l'enforcement
// du graphe (C1, test-graphe.mjs) reste la barriere dure.
//
// Usage : node test-annuaire.mjs   (exit 0 = tout passe)

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { ecrireGraphe } from "./src/graphe.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const CHILD = path.join(__dirname, "test/annuaire-child.mjs");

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
      }
    });
    return new Promise((r) => setTimeout(r, 400)); // laisse le supervisor se lever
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

async function lireAnnuaire(dir, slug, ms = 5000) {
  const f = path.join(dir, `${slug}.json`);
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (fs.existsSync(f)) {
      try {
        return JSON.parse(fs.readFileSync(f, "utf8"));
      } catch {
        /* ecriture en cours, on repasse */
      }
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

const ws = fs.mkdtempSync(path.join(os.tmpdir(), "roster-annuaire-"));
const peersDir = fs.mkdtempSync(path.join(os.tmpdir(), "roster-annuaire-out-"));
const h = new Harness(ws, { ROSTER_CHILD_PATH: CHILD, ROSTER_TEST_PEERS_DIR: peersDir });
await h.start();

await h.rpc("agent.create", { slug: "emetteur", name: "Emetteur", description: "orchestrateur" });
await h.rpc("agent.create", { slug: "cible", name: "Cible", description: "marketing" });
await h.rpc("agent.create", { slug: "tiers", name: "Tiers", description: "dev" });
await h.rpc("agent.create", { slug: "isole", name: "Isole", description: "seul" });

// emetteur <-> cible SEULEMENT. tiers et isole sont hors des aretes d'emetteur.
ecrireGraphe(ws, [["emetteur", "cible"]]);

await h.rpc("agent.start", { agent: "emetteur" });
await h.rpc("agent.start", { agent: "isole" });

const annEmetteur = await lireAnnuaire(peersDir, "emetteur");
const annIsole = await lireAnnuaire(peersDir, "isole");

check(Array.isArray(annEmetteur), "PRE : l'annuaire d'emetteur a bien ete capture");
const slugsE = (annEmetteur ?? []).map((p) => p.slug);
const cibleEntry = (annEmetteur ?? []).find((p) => p.slug === "cible");

// 1. CONTROLE POSITIF
check(slugsE.includes("cible"), "POSITIF-1 : l'annuaire d'emetteur contient son pair autorise (cible)");
check(cibleEntry?.role === "marketing", "POSITIF-2 : le pair porte son ROLE (= description : 'marketing')");
check(cibleEntry?.wakeable === true, "POSITIF-3 : le pair est marque joignable (participant du bus)");

// 2. SCOPING
check(!slugsE.includes("tiers"), "SCOPING-1 : l'annuaire NE contient PAS un agent hors des aretes (tiers)");
check(slugsE.length === 1, "SCOPING-2 : emetteur n'a QUE son unique pair, pas la liste complete");

// 3. DENY-BY-DEFAULT
check(Array.isArray(annIsole) && annIsole.length === 0, "DENY : un agent sans arete recoit un annuaire VIDE");

await h.stop();
fs.rmSync(ws, { recursive: true, force: true });
fs.rmSync(peersDir, { recursive: true, force: true });

console.log(echecs === 0 ? "\nANNUAIRE : tout est vert" : `\nANNUAIRE : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
