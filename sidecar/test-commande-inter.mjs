// COMMANDES CC INTER-AGENTS - vecteur d'enforcement sur le VRAI chemin IPC.
//
// CE QUE CE VECTEUR JUGE (pas par assertion de code, sur le chemin bus-out reel) :
//   1. CONTROLE POSITIF : un coordinateur envoie une commande de l'allowlist a son
//      subordonne DIRECT -> elle est DISPATCHEE (pas enrobee [BUS]) et sa SORTIE
//      revient a l'expediteur (message bus). Le systeme sait dire OUI.
//   2. Un pair RELIE mais NON coordinateur envoie la meme commande -> REFUS : rien
//      n'est dispatche, rien ne revient, un evenement commande-inter.refus est emis.
//   3. Une commande HORS allowlist (defaut-deny) -> laissee passer en [BUS] normal,
//      JAMAIS dispatchee : elle atterrit dans l'inbox de la cible comme un info.
//
// Le controle positif passe EN PREMIER (un moteur qui refuserait/laisserait tout
// passer rendrait les autres verts a tort).
//
// FALSIFICATION (regle 9) : sous ROSTER_SABOTAGE=allowlist-inter-ouverte, le
// defaut-deny tombe -> la commande hors-liste du point 3 est dispatchee au lieu
// d'atterrir en [BUS], donc l'assertion "elle est dans l'inbox" rougit.
//
// Usage : node test-commande-inter.mjs   (exit 0 = tout passe)

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { ecrireGraphe } from "./src/graphe.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const CHILD = path.join(__dirname, "test/commande-inter-child.mjs");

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
        if (p) (msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error?.message)));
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Enveloppes `info` de l'inbox d'un agent, filtrees par emetteur si donne. */
function inboxInfos(ws, slug, from) {
  const p = path.join(ws, "agents", slug, "bus", "inbox.jsonl");
  if (!fs.existsSync(p)) return [];
  return fs
    .readFileSync(p, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .filter((e) => e.type === "info" && (!from || e.from === from));
}

async function scenario({ edges, coordinateurs = {}, sender, to, sendText, extraAgents = [], attendre }) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "roster-cmdinter-"));
  const h = new Harness(ws, {
    ROSTER_CHILD_PATH: CHILD,
    ROSTER_TEST_PEER_TO: to,
    ROSTER_TEST_SEND_TEXT: sendText,
    ROSTER_CMD_TIMEOUT_MS: "3000",
    ROSTER_CLEAR_TIMEOUT_MS: "3000",
  });
  await h.start();
  for (const a of new Set([sender, to, ...extraAgents])) {
    await h.rpc("agent.create", { slug: a, name: a });
  }
  ecrireGraphe(ws, edges);
  for (const [ag, coord] of Object.entries(coordinateurs)) {
    await h.rpc("agent.coordinateur", { agent: ag, coordinateur: coord });
  }
  await h.rpc("agent.start", { agent: to }); // la CIBLE demarree : elle repond au dispatch
  await h.rpc("agent.start", { agent: sender }); // l'EMETTEUR envoie sur son start
  await h.waitEvent(attendre, 8000).catch(() => null);
  await sleep(700);
  const result = {
    cibleInboxDeSender: inboxInfos(ws, to, sender),
    senderInboxDeCible: inboxInfos(ws, sender, to),
    dispatch: h.events.some((m) => m.event === "commande-inter.dispatch" && m.params.to === to),
    refus: h.events.some((m) => m.event === "commande-inter.refus" && m.params.to === to),
  };
  await h.stop();
  fs.rmSync(ws, { recursive: true, force: true });
  return result;
}

const sabote = (process.env.ROSTER_SABOTAGE ?? "")
  .split(",")
  .map((s) => s.trim())
  .includes("allowlist-inter-ouverte");

// 1. POSITIF : coordinateur -> subordonne, commande de l'allowlist.
{
  const r = await scenario({
    edges: [["emetteur", "cible"]],
    coordinateurs: { cible: "emetteur" },
    sender: "emetteur",
    to: "cible",
    sendText: "/context",
    attendre: (m) => m.event === "commande-inter.resultat" && m.params.a === "emetteur",
  });
  check(r.dispatch, "POSITIF-1 : la commande du coordinateur est DISPATCHEE (evenement commande-inter.dispatch)");
  check(r.cibleInboxDeSender.length === 0, "POSITIF-2 : elle n'est PAS enrobee [BUS] (rien dans l'inbox de la cible)");
  const resu = r.senderInboxDeCible.find((e) => (e.payload?.text ?? "").includes("OUT:/context"));
  check(!!resu, "POSITIF-3 : la SORTIE (built-in, assistant complet) revient a l'expediteur");
}

// 2. NON-COORDINATEUR : pair relie mais pas le coordinateur -> refus.
{
  const r = await scenario({
    edges: [["tiers", "cible"]],
    coordinateurs: { cible: "emetteur" },
    extraAgents: ["emetteur"],
    sender: "tiers",
    to: "cible",
    sendText: "/context",
    attendre: (m) => m.event === "commande-inter.refus" && m.params.to === "cible",
  });
  check(r.refus, "REFUS-1 : un pair NON coordinateur est refuse (evenement commande-inter.refus)");
  check(!r.dispatch, "REFUS-2 : rien n'est dispatche");
  check(r.cibleInboxDeSender.length === 0, "REFUS-3 : rien n'atterrit dans l'inbox de la cible");
  check(r.senderInboxDeCible.length === 0, "REFUS-4 : aucune sortie ne revient a l'expediteur");
}

// 3. HORS ALLOWLIST : defaut-deny -> [BUS] normal, jamais dispatche.
//    C'est CE point que le levier allowlist-inter-ouverte fait rougir.
{
  const r = await scenario({
    edges: [["emetteur", "cible"]],
    coordinateurs: { cible: "emetteur" },
    sender: "emetteur",
    to: "cible",
    sendText: "/deploy", // hors COMMANDES_INTER_AGENTS
    attendre: (m) =>
      (m.event === "bus.published" && m.params.to === "cible") ||
      (m.event === "commande-inter.dispatch" && m.params.to === "cible"),
  });
  check(!r.dispatch, "DENY-1 : une commande hors-liste n'est PAS dispatchee");
  check(
    r.cibleInboxDeSender.length >= 1,
    sabote
      ? "DENY-2 (FALSIF attendue) : sous le levier, /deploy est dispatche au lieu d'atterrir en [BUS]"
      : "DENY-2 : elle atterrit en [BUS] normal dans l'inbox de la cible",
  );
}

console.log(echecs === 0 ? "\nCOMMANDES INTER-AGENTS : tout est vert" : `\nCOMMANDES INTER-AGENTS : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
