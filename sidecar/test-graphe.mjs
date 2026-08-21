// GRAPHE DE COMMUNICATION - vecteur d'enforcement (C1, 21/08).
//
// CE QUE CE VECTEUR JUGE, sur le VRAI chemin IPC (pas par assertion de code) :
//   1. CONTROLE POSITIF, en premier : un envoi agent->agent le long d'une arete
//      AUTORISEE atterrit dans l'inbox du pair. Le systeme sait dire OUI.
//   2. Un envoi agent->agent SANS arete est REFUSE : rien dans l'inbox du pair,
//      un evenement security.hors-graphe est emis, et l'enfant recoit un echec.
//   3. Une arete vers un TIERS n'autorise pas ce lien-ci (deny-by-default : seul
//      ce qui est declare passe).
//   4. CONTROLE - le graphe borne les AGENTS, pas l'operateur : un bus.publish
//      RPC (chemin humain/UI) passe meme graphe vide. Sans ce controle, une
//      garde qui refuserait TOUT passerait les points 2 et 3.
//
// Le controle positif passe EN PREMIER a dessein : un run ou il echoue ne dit
// rien des refus qui suivent (un moteur qui refuse tout les rendrait tous verts,
// cf feedback_negative_conclusion_needs_positive_control).
//
// FALSIFICATION (regle 9) : sous ROSTER_SABOTAGE=hors-graphe-passe, la garde ne
// s'execute plus. Les points 2 et 3 deviennent faux (le message arrive, aucun
// evenement de securite) -> le run rougit. La suite test-falsification.mjs exige
// exactement ce rougissement. Un vecteur qui resterait vert sous ce levier ne
// mesurerait pas le graphe.
//
// Usage : node test-graphe.mjs   (exit 0 = tout passe)

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { ecrireGraphe } from "./src/graphe.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const CHILD = path.join(__dirname, "test/graphe-child.mjs");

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
  async rpcRefuse(method, params) {
    try {
      await this.rpc(method, params);
      return null;
    } catch (e) {
      return e;
    }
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

const inboxInfos = (ws, slug, from) => {
  const p = path.join(ws, "agents", slug, "bus", "inbox.jsonl");
  if (!fs.existsSync(p)) return [];
  return fs
    .readFileSync(p, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .filter((e) => e.type === "info" && (!from || e.from === from));
};

/**
 * Lance un supervisor sur un workspace neuf, cree emetteur + les agents cites,
 * pose le graphe, demarre emetteur (qui envoie un info a `to` via l'enfant), et
 * rend ce qui s'est passe cote pair + cote securite.
 */
async function scenario({ aretes, to, autresAgents = [] }) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "roster-graphe-"));
  const h = new Harness(ws, { ROSTER_CHILD_PATH: CHILD, ROSTER_TEST_PEER_TO: to });
  await h.start();
  await h.rpc("agent.create", { slug: "emetteur", name: "Emetteur" });
  for (const a of new Set([to, ...autresAgents])) {
    await h.rpc("agent.create", { slug: a, name: a });
  }
  ecrireGraphe(ws, aretes);
  await h.rpc("agent.start", { agent: "emetteur" });
  // Attendre que l'envoi aboutisse OU soit refuse ; sinon laisser un court delai.
  await h
    .waitEvent(
      (m) =>
        (m.event === "bus.published" && m.params.to === to) ||
        (m.event === "security.hors-graphe" && m.params.to === to),
      6000
    )
    .catch(() => null);
  await new Promise((r) => setTimeout(r, 300));
  const arrived = inboxInfos(ws, to, "emetteur").length > 0;
  const horsGraphe = h.events.some((m) => m.event === "security.hors-graphe" && m.params.to === to);
  await h.stop();
  fs.rmSync(ws, { recursive: true, force: true });
  return { arrived, horsGraphe };
}

// ---------------------------------------------------------------------------
// 1. CONTROLE POSITIF - une arete autorisee laisse passer.
// ---------------------------------------------------------------------------
{
  const r = await scenario({ aretes: [["emetteur", "cible"]], to: "cible" });
  check(r.arrived, "POSITIF-1 : arete emetteur<->cible => l'info atterrit dans l'inbox de cible");
  check(!r.horsGraphe, "POSITIF-2 : aucun refus de securite sur un envoi autorise");
}

// ---------------------------------------------------------------------------
// 2. Sans arete : refuse, trace, rien dans l'inbox.
// ---------------------------------------------------------------------------
{
  const r = await scenario({ aretes: [], to: "cible" });
  check(!r.arrived, "REFUS-1 : graphe vide => l'info N'atteint PAS cible (deny-by-default)");
  check(r.horsGraphe, "REFUS-2 : le refus emet un evenement security.hors-graphe");
}

// ---------------------------------------------------------------------------
// 3. Une arete vers un tiers n'autorise pas CE lien.
// ---------------------------------------------------------------------------
{
  const r = await scenario({ aretes: [["emetteur", "autre"]], to: "cible", autresAgents: ["autre"] });
  check(!r.arrived, "TIERS-1 : arete emetteur<->autre => l'envoi vers cible reste refuse");
  check(r.horsGraphe, "TIERS-2 : ce refus est trace comme hors-graphe");
}

// ---------------------------------------------------------------------------
// 4. CONTROLE - le graphe borne les AGENTS, pas l'operateur (chemin RPC humain).
//    Sans ce controle, une garde qui refuserait tout passerait 2 et 3.
// ---------------------------------------------------------------------------
{
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "roster-graphe-rpc-"));
  const h = new Harness(ws);
  await h.start();
  await h.rpc("agent.create", { slug: "un", name: "Un" });
  await h.rpc("agent.create", { slug: "deux", name: "Deux" });
  ecrireGraphe(ws, []); // graphe VIDE
  const res = await h.rpcRefuse("bus.publish", {
    envelope: { from: "un", to: "deux", type: "info", payload: { text: "via operateur" } },
  });
  check(res === null, "RPC-1 : bus.publish (chemin humain/UI) passe meme graphe vide");
  check(
    inboxInfos(ws, "deux", "un").length > 0,
    "RPC-2 : et l'info operateur atterrit bien dans l'inbox"
  );
  await h.stop();
  fs.rmSync(ws, { recursive: true, force: true });
}

console.log(echecs === 0 ? "\nGRAPHE : tout est vert" : `\nGRAPHE : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
