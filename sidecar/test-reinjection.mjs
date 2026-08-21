// REINJECTION D'ANNUAIRE AU REVEIL - vecteur C2b (21/08).
//
// CE QUE CE VECTEUR JUGE, sur le VRAI superviseur (enfants stub, a sec, 0 SDK) :
// quand le graphe de communication d'un agent CHANGE pendant qu'il dort, l'agent
// qui se reveille RECOIT son annuaire A JOUR (il apprend le pair ajoute), au lieu
// de reprendre avec une connaissance perimee. Ce n'est PAS un trou de securite
// (l'enforcement C1 tient toujours), c'est un trou de CONNAISSANCE - et c'est ce
// que la reinjection comble.
//
// Deux agents dans le MEME run, pour prouver que la detection DISCRIMINE :
//   - dormeur : son graphe CHANGE pendant le sommeil (on ajoute 'nouveau').
//     Au reveil il doit recevoir un tour qui nomme 'nouveau'. C'est la GARANTIE.
//   - stable : son graphe NE bouge PAS. Au reveil il ne doit recevoir AUCUNE
//     reinjection. C'est le CONTROLE POSITIF : sans lui, un superviseur qui
//     repousserait l'annuaire A CHAQUE reveil passerait la garantie par accident.
//
// CONTROLE POSITIF DE LA FALSIF (dans le meme run) : on verifie d'abord que
// l'agent s'est bien REVEILLE (son enfant a recu le message). Sans ce controle,
// "la bande ne recoit pas d'annuaire" et "rien ne s'est reveille" rendraient le
// meme resultat - un faux vert. La reinjection est poussee AVANT le message de
// reveil dans startAgent : un enfant qui a recu le bus-in mais pas de `send` n'a
// donc PAS ete reinjecte (ce n'est pas une course).
//
// FALSIFICATION (regle 9) : sous ROSTER_SABOTAGE=reinjection-non-declenchee, la
// detection est desactivee. dormeur se reveille quand meme (le bus-in arrive)
// mais ne recoit AUCUN annuaire frais -> la garantie (M3/M4) rougit, tandis que
// le reveil (M2) et le controle stable (P3) restent verts. C'est ce que la suite
// test-falsification.mjs exige : vert sans levier, rouge avec.
//
// Usage : node test-reinjection.mjs   (exit 0 = tout passe)

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { ecrireGraphe, ajouterArete } from "./src/graphe.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const CHILD = path.join(__dirname, "test/reveil-child.mjs");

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

// Journal ecrit par reveil-child : ce que l'enfant a RECU (start/send/bus-in).
const lireJournal = (ws, slug) => {
  try {
    return fs
      .readFileSync(path.join(ws, `reveil-${slug}.jsonl`), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  } catch {
    return [];
  }
};
async function attendreJournal(ws, slug, pred, ms = 12000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const j = lireJournal(ws, slug);
    if (pred(j)) return j;
    await new Promise((r) => setTimeout(r, 100));
  }
  return lireJournal(ws, slug);
}

const ws = fs.mkdtempSync(path.join(os.tmpdir(), "roster-reinjection-"));

const h = new Harness(ws, {
  ROSTER_CHILD_PATH: CHILD,
  // Pas de dodo automatique : on endort a la main (agent.suspend) pour un
  // deroule deterministe. Plafond large : on ne teste pas le plafond ici.
  ROSTER_IDLE_SUSPEND_MS: "3600000",
  ROSTER_IDLE_SCAN_MS: "3600000",
  ROSTER_MAX_AWAKE: "50",
});
await h.start();

await h.rpc("agent.create", { slug: "ancien", name: "Ancien", description: "le pair de la premiere heure" });
await h.rpc("agent.create", { slug: "nouveau", name: "Nouveau", description: "le pair ajoute pendant le sommeil" });
await h.rpc("agent.create", { slug: "dormeur", name: "Dormeur", description: "celui dont le graphe change en dormant" });
await h.rpc("agent.create", { slug: "stable", name: "Stable", description: "celui dont le graphe ne bouge pas" });
await h.rpc("agent.create", { slug: "reveilleur", name: "Reveilleur", description: "envoie le message qui reveille" });

// Graphe initial : dormeur-ancien et stable-ancien. reveilleur n'a besoin
// d'aucune arete : la RPC bus.publish ne passe pas par l'enforcement C1 (celui-ci
// ne s'applique qu'au canal IPC des enfants, pas au poste).
ecrireGraphe(ws, [["dormeur", "ancien"], ["stable", "ancien"]]);

// ---- MAIN : dormeur, graphe qui CHANGE pendant le sommeil ----
await h.rpc("agent.start", { agent: "dormeur" });
check(await h.attendreStatut("dormeur", "idle"), "M0 : dormeur eveille");
await h.rpc("agent.suspend", { agent: "dormeur" });
check(await h.attendreStatut("dormeur", "stopped"), "M1 : dormeur endormi (stoppe, sa signature d'annuaire est stampee)");

// PENDANT LE SOMMEIL : on ajoute le pair 'nouveau' au graphe de dormeur.
ajouterArete(ws, "dormeur", "nouveau");

// Un message le reveille.
await h.rpc("bus.publish", {
  envelope: { from: "reveilleur", to: "dormeur", type: "info", payload: { text: "reveille-toi" } },
});
const jd = await attendreJournal(ws, "dormeur", (j) => j.some((e) => e.type === "send"));
check(jd.some((e) => e.type === "bus-in"), "M2 (controle positif falsif) : dormeur s'est REVEILLE (son enfant a recu le message)");
const reinj = jd.find((e) => e.type === "send");
check(
  !!reinj && /Nouveau/.test(reinj.text) && /\[nouveau\]/.test(reinj.text),
  "M3 (GARANTIE) : au reveil, dormeur RECOIT l'annuaire frais qui nomme le pair ajoute pendant son sommeil"
);
check(
  h.events.some(
    (m) => m.event === "agent.annuaire-reinjecte" && m.params.agent === "dormeur" && m.params.pairs.includes("nouveau")
  ),
  "M4 : l'evenement de reinjection est emis, avec le pair frais dans la liste"
);

// ---- POSITIF (controle discriminant, MEME run) : stable, graphe INCHANGE ----
await h.rpc("agent.start", { agent: "stable" });
check(await h.attendreStatut("stable", "idle"), "P0 : stable eveille");
await h.rpc("agent.suspend", { agent: "stable" });
check(await h.attendreStatut("stable", "stopped"), "P1 : stable endormi");

// AUCUN changement de graphe pour stable pendant son sommeil.
await h.rpc("bus.publish", {
  envelope: { from: "reveilleur", to: "stable", type: "info", payload: { text: "reveille-toi" } },
});
const js = await attendreJournal(ws, "stable", (j) => j.some((e) => e.type === "bus-in"));
check(js.some((e) => e.type === "bus-in"), "P2 : stable s'est reveille");
// La reinjection, si elle devait avoir lieu, est poussee AVANT le bus-in dans
// startAgent. bus-in present + AUCUN send => aucune reinjection : la detection
// n'est pas un repush systematique, elle a bien vu que rien n'avait change.
check(
  !js.some((e) => e.type === "send"),
  "P3 (DISCRIMINANT) : graphe INCHANGE => AUCUNE reinjection (pas un repush systematique)"
);
check(
  !h.events.some((m) => m.event === "agent.annuaire-reinjecte" && m.params.agent === "stable"),
  "P4 : aucun evenement de reinjection pour stable"
);

await h.stop();
fs.rmSync(ws, { recursive: true, force: true });
console.log(echecs === 0 ? "\nREINJECTION ANNUAIRE : tout est vert" : `\nREINJECTION ANNUAIRE : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
