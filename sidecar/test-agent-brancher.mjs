// BRANCHEMENT DES OUTILS SELECTIONNES (brique 3, Lot A) - G3 : rien branche SANS
// selection (subsume G2).
//
// A SEC, sans session SDK. agent.create ne demarre pas l'agent : on l'appelle par
// le vrai canal RPC et on lit les fichiers d'attribution ecrits (ou non).
//
// G3 (regle 9) : agent.create branche EXACTEMENT les outils coches (outils_a_brancher).
//   Temoin 1 (defaut = rien, SUBSUME G2) : sans selection -> aucune attribution.
//   Temoin 2 (selection X = exactement X) : selection de X -> l'agent a X et rien d'autre.
//   Levier branche-hors-selection : sous sabotage, un plugin NON selectionne est
//   branche -> le temoin 2 rougit.
// Anti-degenerescence : les temoins nomment des ids concrets ; la falsif compare a
// une PRESENCE d'un id NON demande, pas a "liste non vide".
//
// Usage : node sidecar/test-agent-brancher.mjs

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");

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
    this.ws = fs.mkdtempSync(path.join(os.tmpdir(), "roster-brancher-"));
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, ROSTER_WORKSPACE: this.ws, ...this.extraEnv },
    });
    this.send = makeWriter(this.proc.stdin);
    readJsonLines(this.proc.stdout, (msg) => {
      if (typeof msg.id !== "number") return;
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error?.message ?? "echec"));
    });
  }
  rpc(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.send({ id, method, params }); });
  }
  lire(fichier) {
    const f = path.join(this.ws, fichier);
    if (!fs.existsSync(f)) return null;
    return JSON.parse(fs.readFileSync(f, "utf8"));
  }
  plugins(slug) {
    return this.lire("skills-plugins-attributions.json")?.[slug]?.plugins ?? null;
  }
  connecteurs(slug) {
    return this.lire("connecteurs-attributions.json")?.[slug] ?? null;
  }
  stop() {
    try { this.proc.stdin.end(); } catch { /* deja ferme */ }
    try { this.proc.kill("SIGKILL"); } catch { /* deja mort */ }
    fs.rmSync(this.ws, { recursive: true, force: true });
  }
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

console.log("\n--- G3 : rien branche sans selection, exactement la selection sinon ---");

// CLEAN.
{
  const s = new Sup();
  s.start();
  try {
    // TEMOIN 1 : sans selection -> AUCUNE attribution (subsume G2).
    await s.rpc("agent.create", { slug: "sansreco", name: "SansReco", claude_md: "# x\n" });
    check(
      s.plugins("sansreco") === null && s.connecteurs("sansreco") === null,
      "temoin 1 : sans selection, AUCUN outil branche (G2 preservee)",
    );

    // TEMOIN 2 : selection X -> exactement X.
    await s.rpc("agent.create", {
      slug: "avecsel",
      name: "AvecSel",
      claude_md: "# x\n",
      outils_a_brancher: [
        { type: "plugin", id: "superpowers" },
        { type: "connecteur", id: "notion" },
      ],
    });
    check(same(s.plugins("avecsel"), ["superpowers"]), `temoin 2 : plugin branche = exactement [superpowers] (${JSON.stringify(s.plugins("avecsel"))})`);
    check(same(s.connecteurs("avecsel"), ["notion"]), `temoin 2 : connecteur branche = exactement [notion] (${JSON.stringify(s.connecteurs("avecsel"))})`);

    // Bonus : une CATEGORIE s'expanse en ses plugins.
    await s.rpc("agent.create", {
      slug: "aveccat",
      name: "AvecCat",
      claude_md: "# x\n",
      outils_a_brancher: [{ type: "categorie", id: "dev" }],
    });
    check(
      same(s.plugins("aveccat"), ["vercel", "frontend-design", "context7"]),
      `categorie "dev" expansee en ses plugins (${JSON.stringify(s.plugins("aveccat"))})`,
    );

    // Anti-fantome : un id hors catalogue est ignore (ne casse pas la creation).
    await s.rpc("agent.create", {
      slug: "avecfantome",
      name: "AvecFantome",
      claude_md: "# x\n",
      outils_a_brancher: [
        { type: "plugin", id: "superpowers" },
        { type: "plugin", id: "faux-plugin-fantome" },
      ],
    });
    check(same(s.plugins("avecfantome"), ["superpowers"]), "anti-fantome : un id hors catalogue est ignore, la creation tient");
  } finally {
    s.stop();
  }
}

// SABOTE : la garantie G3 sait echouer. Un plugin NON selectionne est branche.
{
  const s = new Sup({ ROSTER_SABOTAGE: "branche-hors-selection" });
  s.start();
  try {
    await s.rpc("agent.create", {
      slug: "sabote",
      name: "Sabote",
      claude_md: "# x\n",
      outils_a_brancher: [{ type: "plugin", id: "superpowers" }],
    });
    check(
      (s.plugins("sabote") ?? []).includes("context7"),
      "FALSIFICATION : sous branche-hors-selection, un plugin NON coche (context7) est branche (G3 rougit)",
    );
    check(
      !same(s.plugins("sabote"), ["superpowers"]),
      "FALSIFICATION : la selection n'est PLUS 'exactement superpowers' (le temoin 2 rougirait)",
    );
  } finally {
    s.stop();
  }
}

console.log(failures === 0 ? "\nTOUT VERT" : `\n${failures} FAIL`);
process.exit(failures === 0 ? 0 : 1);
