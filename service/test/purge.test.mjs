// Le menage des journaux : ce qui part, ce qui reste, et rien qui bloque.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { ecrireJson, heure, jour } from "../src/fichiers.mjs";
import { COURRIER_JOURS, JOURNAL_MAX, SIGNAUX_JOURS, purger } from "../src/purge.mjs";
import { Regles } from "../src/regles.mjs";
import { monter, neuf } from "./faux.mjs";

const JOUR = 24 * 3_600_000;
const il_y_a = (jours) => new Date(Date.now() - jours * JOUR);
const lire = (f) => fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return l; } });

function remplir(l) {
  const signaux = (jours, agents) => {
    const f = path.join(l.signaux, `${jour(il_y_a(jours))}.jsonl`);
    fs.writeFileSync(f, agents.map((agent) => `${JSON.stringify({ heure: heure(il_y_a(jours)), agent, signal: "outil" })}\n`).join(""));
    return f;
  };
  const f = {
    vieux: signaux(SIGNAUX_JOURS + 5, ["fini-1", "fini-2"]), mele: signaux(SIGNAUX_JOURS + 6, ["fini-1", "ouvert-1"]),
    limite: signaux(SIGNAUX_JOURS, ["fini-1"]), hier: signaux(1, ["fini-1"]),
    attente: l.attente, autre: path.join(l.signaux, "2020-01-01.txt"),
  };
  for (const x of [f.attente, f.autre]) fs.writeFileSync(x, "a garder\n");
  const mot = (jours, de, vers) => JSON.stringify({ time: heure(il_y_a(jours)), from: de, to: vers, start: "x" });
  fs.writeFileSync(l.courrier, [mot(COURRIER_JOURS + 1, "fini-1", "main-agent"), mot(COURRIER_JOURS + 1, "ouvert-1", "main-agent"),
    mot(COURRIER_JOURS + 1, "main-agent", "ouvert-1"), "pas une ligne lisible", mot(COURRIER_JOURS - 1, "fini-1", "main-agent")].join("\n") + "\n");
  return f;
}

test("purge : les durees, ce qu'une mission ouverte garde, et rien d'autre", () => {
  const l = neuf();
  const f = remplir(l);
  const notes = [];
  const passer = () => purger({ lieux: l, tenu: (n) => n === "ouvert-1", noter: (x) => notes.push(x) });
  passer();
  assert.deepEqual(Object.entries(f).filter(([, x]) => !fs.existsSync(x)).map(([n]) => n), ["vieux"]);
  assert.deepEqual(lire(f.mele).map((x) => x.agent), ["ouvert-1"]);
  assert.deepEqual(lire(l.courrier).map((x) => (typeof x === "string" ? x : [x.from, x.to])),
    [["ouvert-1", "main-agent"], ["main-agent", "ouvert-1"], "pas une ligne lisible", ["fini-1", "main-agent"]]);
  assert.equal(fs.statSync(l.courrier).mode & 0o777, 0o600);
  // Rien a enlever : rien n'est reecrit.
  const avant = fs.statSync(l.courrier).ino;
  passer();
  assert.deepEqual([fs.statSync(l.courrier).ino, notes], [avant, []]);
});

test("purge : le journal du service est vide sur place, le precedent garde, et le service continue d'y ecrire", () => {
  const l = neuf();
  const sortie = fs.openSync(l.journal, "a", 0o600);
  const passer = () => purger({ lieux: l, tenu: () => false, noter: assert.fail });
  fs.writeSync(sortie, "x".repeat(JOURNAL_MAX));
  passer();
  assert.equal(fs.existsSync(`${l.journal}.1`), false);
  fs.writeSync(sortie, "y");
  passer();
  fs.writeSync(sortie, "la suite\n");
  fs.closeSync(sortie);
  assert.equal(fs.statSync(`${l.journal}.1`).size, JOURNAL_MAX + 1);
  assert.equal(fs.readFileSync(l.journal, "utf8"), "la suite\n");
});

test("purge : ce qui resiste est dit, et le reste est fait", (t) => {
  const l = neuf();
  const f = remplir(l);
  fs.writeFileSync(l.journal, "z".repeat(JOURNAL_MAX + 1));
  const { unlinkSync, renameSync } = fs;
  t.mock.method(fs, "unlinkSync", (x) => { if (x === f.vieux) throw new Error("EBUSY"); return unlinkSync(x); });
  t.mock.method(fs, "renameSync", (de, vers) => { if (vers === l.courrier) throw new Error("ENOSPC"); return renameSync(de, vers); });
  const notes = [];
  purger({ lieux: l, tenu: () => false, noter: (x) => notes.push(x) });
  assert.deepEqual(notes, [`cleanup skipped ${path.basename(f.vieux)}: EBUSY`, "cleanup skipped messages.jsonl: ENOSPC"]);
  assert.deepEqual([fs.existsSync(f.mele), lire(l.courrier).length, fs.statSync(l.journal).size], [false, 5, 0]);
});

test("purge : un lien vers ailleurs n'est ni vide ni suivi", () => {
  const l = neuf();
  const dehors = path.join(neuf().dossier, "dehors.log");
  fs.writeFileSync(dehors, "w".repeat(JOURNAL_MAX + 1));
  fs.symlinkSync(dehors, l.journal);
  purger({ lieux: l, tenu: () => false, noter: assert.fail });
  assert.equal(fs.statSync(dehors).size, JOURNAL_MAX + 1);
});

test("purge : tenus, les agents d'une mission ouverte, leurs equipiers, et ce que Berlioz ne sait plus lire", () => {
  const m = monter();
  const abimes = { signaler: () => {}, lister: () => [{ quoi: "agent", nom: "perdu" }, { quoi: "automatisation", nom: "matin" }] };
  m.agents.regles = new Regles({ lieux: m.l, agents: m.agents, emettre: () => {}, abimes });
  const ouvrir = (p) => m.agents.ouvrir(p).nom;
  const principal = ouvrir({ type: "principal" });
  const [ouverte, close, illisible] = [1, 2, 3].map(() => ouvrir({ type: "travail" }));
  const equipier = ouvrir({ type: "equipier", parent: ouverte, role: "relecteur" });
  const faits = (nom) => path.join(m.agents.fiche(nom).mission, "facts.json");
  ecrireJson(faits(close), { ...JSON.parse(fs.readFileSync(faits(close), "utf8")), etat: "close" });
  fs.writeFileSync(faits(illisible), "{");
  assert.deepEqual([...m.agents.regles.tenusParMission()].sort(), [equipier, illisible, ouverte, "perdu"].sort());
  assert.ok(!m.agents.regles.tenusParMission().has(principal));
});
