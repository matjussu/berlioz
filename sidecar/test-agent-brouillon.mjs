// FALSIFICATION DE LA CREATION D'AGENT (brique 1, Lot A) - G1 : RIEN sur disque
// tant que non valide.
//
// A SEC, sans session SDK ni quota. Une doublure d'enfant (test/brouillon-child)
// emet `brouillon-out` par le VRAI canal IPC, exactement comme l'outil MCP
// agent_brouillon. Sont reellement exerces : le verbe agent.brouiller, le handler
// brouillon-out, le journal (marqueur SANS corps), l'evenement transient
// intendance.brouillon, et la propriete G1.
//
// LA GARANTIE PROUVE QU'ELLE SAIT ECHOUER (regle 9). Sous ROSTER_SABOTAGE=
// brouillon-ecrit-disque, le brouillon MATERIALISE l'agent sur disque AVANT toute
// validation. On exige alors que la MEME assertion (agents/<slug> absent) rougisse.
// Une garantie qui resterait verte sous le sabotage ne prouverait rien.
//
// Anti-degenerescence (regle 9) : on affirme une ABSENCE concrete d'un chemin
// NOMME (agents/nora) et une PRESENCE sous levier - pas un compteur a zero, pas
// une liste vide. Et on verifie que le corps du brouillon voyage bien (temoin
// positif) au lieu de "rien ne s'est passe, donc vert".
//
// Usage : node sidecar/test-agent-brouillon.mjs

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const ENFANT = path.join(__dirname, "test/brouillon-child.mjs");
const SENTINELLE = "SENTINELLE-BROUILLON-7Z3";

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
  return ok;
};

class Sup {
  constructor(env = {}) {
    this.extraEnv = env;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
    this.ws = fs.mkdtempSync(path.join(os.tmpdir(), "roster-brouillon-"));
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: {
        ...process.env,
        ROSTER_WORKSPACE: this.ws,
        ROSTER_CHILD_PATH: ENFANT,
        ROSTER_BROUILLON_SENTINELLE: SENTINELLE,
        ...this.extraEnv,
      },
    });
    this.send = makeWriter(this.proc.stdin);
    readJsonLines(this.proc.stdout, (msg) => {
      if (typeof msg.id === "number") {
        const p = this.pending.get(msg.id);
        if (p) {
          this.pending.delete(msg.id);
          msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error?.message ?? "echec"));
        }
        return;
      }
      this.events.push(msg);
      for (const w of [...this.waiters]) {
        if (w.pred(msg)) {
          this.waiters.splice(this.waiters.indexOf(w), 1);
          clearTimeout(w.timer);
          w.resolve(msg);
        }
      }
    });
  }
  rpc(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }
  waitEvent(pred, ms = 15000) {
    const hit = this.events.find(pred);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w.timer !== timer);
        reject(new Error("evenement attendu absent (timeout)"));
      }, ms);
      this.waiters.push({ pred, resolve, timer });
    });
  }
  stop() {
    try { this.proc.stdin.end(); } catch { /* deja ferme */ }
    try { this.proc.kill("SIGKILL"); } catch { /* deja mort */ }
    fs.rmSync(this.ws, { recursive: true, force: true });
  }
}

/** Un cycle complet : brouiller -> attendre l'evenement -> mesurer le disque et
 *  l'etat de l'operation AVANT toute validation. `sabote` active le levier. */
async function scenario(sabote) {
  const s = new Sup(sabote ? { ROSTER_SABOTAGE: "brouillon-ecrit-disque" } : {});
  s.start();
  try {
    await s.rpc("agent.brouiller", {
      nom: "Nora",
      role: "Assistante d'ingenierie",
      slug: "nora",
    });
    const ev = await s.waitEvent((m) => m.event === "intendance.brouillon");
    // MESURE DU DISQUE au moment ou le brouillon est pousse et AVANT toute
    // validation : c'est exactement la fenetre que G1 protege.
    const agentDir = path.join(s.ws, "agents", "nora");
    const surDisque = fs.existsSync(agentDir);
    // Attendre la cloture de l'operation pour juger son etat derive et son journal.
    let op = null;
    for (let i = 0; i < 50 && !(op && op.close_a); i++) {
      op = await s.rpc("intendance.operations").then((l) => l?.[0] ?? null);
      if (op?.close_a) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    return { ev, surDisque, op };
  } finally {
    s.stop();
  }
}

console.log("\n--- G1 : rien sur disque tant que non valide (creation d'agent) ---");

// CLEAN : le brouillon voyage, RIEN n'est ecrit.
{
  const { ev, surDisque, op } = await scenario(false);
  check(
    typeof ev?.params?.claude_md === "string" && ev.params.claude_md.includes(SENTINELLE),
    "temoin positif : le brouillon (avec sa sentinelle) est bien pousse a l'ecran par l'evenement transient",
  );
  check(ev?.params?.slug === "nora", "l'evenement porte le slug cible (nora), saisi a l'ecran");
  check(
    surDisque === false,
    "G1 : AUCUN fichier d'agent sur disque avant validation (agents/nora absent)",
  );
  check(
    !!op && op.etat === "faite" && op.ecritures.some((e) => e.verbe === "agent.brouillon" && e.ok),
    `l'operation se clot "faite" avec un marqueur agent.brouillon (etat lu : ${op?.etat})`,
  );
  check(
    !!op && !op.ecritures.some((e) => (e.detail ?? "").includes(SENTINELLE)),
    "le corps du brouillon n'est PAS dans le journal : il voyage par l'evenement, pas sur disque",
  );
}

// SABOTE : la garantie sait echouer. Le brouillon materialise l'agent AVANT
// validation -> le fichier apparait -> l'assertion G1 rougirait en prod.
{
  const { surDisque } = await scenario(true);
  check(
    surDisque === true,
    "FALSIFICATION : sous brouillon-ecrit-disque, l'agent EST materialise sur disque avant validation (la garantie sait rougir)",
  );
}

console.log(failures === 0 ? "\nTOUT VERT" : `\n${failures} FAIL`);
process.exit(failures === 0 ? 0 : 1);
