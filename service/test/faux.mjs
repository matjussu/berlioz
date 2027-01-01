// Le service sans Claude Code : un dossier jetable et un faux harnais.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Agents } from "../src/agents.mjs";
import { lieux, preparerLieux } from "../src/fichiers.mjs";

// Un dossier jetable, retire quand le fichier de tests se termine, reussi ou non : c'est le seul endroit des tests qui en cree.
// Sur Mac, le dossier temporaire est derriere un lien (/var), que le service resout.
const jetables = [];
export const jetable = (prefixe = "berlioz-") => {
  const d = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), prefixe));
  jetables.push(d);
  return d;
};
process.once("SIGTERM", () => process.exit(143)); // delai depasse : Node arrete le fichier par ce signal, sans passer par "exit"
process.on("exit", () => { for (const d of jetables) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 }); });

export const neuf = () => { const l = lieux(jetable()); preparerLieux(l); return l; };

// Un faux harnais : des terminaux qui ne font que retenir ce qu'on leur tape.
function fauxHarnais() {
  const h = { lances: [], ecouteurs: new Map(), jauge: () => null, examiner: () => ({ sessions: [] }) };
  const ouvrir = (mode) => (agent, consigne, options) => {
    let finir;
    const t = {
      consigne, options, pid: 999_999_999, vivant: true, tape: "", agent, mode,
      fin: new Promise((ok) => { finir = ok; }),
      surSortie: (f) => { t.dire = f; }, tampon: () => "TAMPON", tailler: () => {},
      frapper: (d) => { t.tape += d; },
      tuer: () => { t.vivant = false; finir({ code: 0, signal: 9 }); },
    };
    h.lances.push(t);
    return t;
  };
  h.lancer = ouvrir("lancer");
  h.reprendre = ouvrir("reprendre");
  h.signaux = (a, f) => { h.ecouteurs.set(a.nom, f); return () => {}; };
  h.recevoir = (nom, _, charge) => h.ecouteurs.get(nom)(charge) ?? null;
  h.pretAEcrire = () => h.libre ?? true;
  h.ecrire = async (a, t) => { h.lances.findLast((l) => l.agent.nom === a.nom).frapper(t); };
  h.limite = async () => h.vu ?? null;
  h.fermerLimite = async () => {};
  h.eteindre = async (a) => { h.lances.findLast((l) => l.agent.nom === a.nom).tuer(); };
  return h;
}

export function monter(l = neuf()) {
  const h = fauxHarnais();
  const evenements = [];
  const agents = new Agents({ lieux: l, harnais: { "claude-code": h }, emettre: (e, p) => evenements.push([e, p]) });
  const dire = (signal, plus = {}, t = h.lances.at(-1)) =>
    agents.recevoir({ agent: t.agent.nom, lancement: t.agent.lancement, heure: Date.now(), genre: "signal", charge: { signal, ...plus } });
  return { l, h, agents, evenements, dire };
}

export const attendre = async (f, ms = 3000) => {
  for (const t = Date.now(); Date.now() - t < ms; ) { if (f()) return; await new Promise((r) => setTimeout(r, 20)); }
  assert.fail("delai depasse");
};
