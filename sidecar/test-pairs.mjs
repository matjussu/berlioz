// VERBE agent.pairs - vecteur C5 (21/08), le point dur de Matteo.
//
// CE QUE CE VECTEUR JUGE, sur le VRAI superviseur (a sec, aucun agent demarre) :
//   1. AJOUT depuis A -> visible dans les pairs de B, par DERIVATION, sans 2e
//      ecriture (une seule arete canonique dans graphe.json).
//   2. RETRAIT depuis A -> disparait chez B (retrait des deux cotes).
//   3. Toute modif du graphe est TRACEE (evenement d'audit = garde-fou visibilite).
//   4. Un pair INCONNU est refuse (pas de reference morte).
//
// FALSIFICATION (regle 9) :
//   - "pairs-liste-par-agent" : le verbe ecrit une liste par agent au lieu d'une
//     arete canonique -> B ne derive plus A -> le point 1 (sans 2e ecriture)
//     rougit. C'est la forme a deux verites que le graphe interdit.
//   - "pairs-modif-sans-audit" : le verbe ne trace plus -> le point 3 rougit.
//
// Usage : node test-pairs.mjs   (exit 0 = tout passe)

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-pairs-"));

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
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, ROSTER_WORKSPACE: WS },
    });
    this.send = makeWriter(this.proc.stdin);
    let ready;
    const p = new Promise((r) => (ready = r));
    readJsonLines(this.proc.stdout, (msg) => {
      if (typeof msg.id === "number") {
        const pend = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.ok) pend.resolve(msg.result);
        else pend.reject(new Error(msg.error.message));
      } else if (msg.event) {
        this.events.push(msg);
        if (msg.event === "supervisor.ready") ready();
      }
    });
    return p;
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
  async stop() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.on("exit", r));
  }
}

const pairsDe = async (h, agent) => (await h.rpc("agent.pairs.lire", { agent })).pairs;
const aretesDuGraphe = () => {
  try {
    return JSON.parse(fs.readFileSync(path.join(WS, "graphe.json"), "utf8")).aretes ?? [];
  } catch {
    return [];
  }
};

const h = new Harness();
await h.start();
for (const s of ["a", "b", "c"]) await h.rpc("agent.create", { slug: s, name: s });

// 1. AJOUT depuis A -> visible chez B, une seule ecriture.
await h.rpc("agent.pairs", { agent: "a", origine: "bureau", pairs: ["b"] });
check((await pairsDe(h, "a")).includes("b"), "AJOUT-1 : A a bien B dans ses pairs");
check(
  (await pairsDe(h, "b")).includes("a"),
  "AJOUT-2 : le pair ajoute depuis A est VISIBLE chez B (derivation, sans 2e ecriture)"
);
check(aretesDuGraphe().length === 1, "AJOUT-3 : une seule arete canonique dans graphe.json");

// 3. AUDIT : la modif est tracee.
check(
  h.events.some((m) => m.event === "graphe.modifie" && m.params.agent === "a"),
  "AUDIT : toute modif du graphe emet un evenement de tracabilite"
);

// 2. RETRAIT depuis A -> disparait chez B.
await h.rpc("agent.pairs", { agent: "a", origine: "bureau", pairs: [] });
check(!(await pairsDe(h, "b")).includes("a"), "RETRAIT : retirer depuis A fait disparaitre le lien chez B (des deux cotes)");
check(aretesDuGraphe().length === 0, "RETRAIT-2 : plus aucune arete apres retrait");

// 4. Un pair inconnu est refuse.
const refus = await h.rpcRefuse("agent.pairs", { agent: "a", pairs: ["fantome"] });
check(refus !== null, "INCONNU : un pair qui n'est pas un agent existant est REFUSE (pas de reference morte)");

await h.stop();
fs.rmSync(WS, { recursive: true, force: true });
console.log(echecs === 0 ? "\nAGENT.PAIRS : tout est vert" : `\nAGENT.PAIRS : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
