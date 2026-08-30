// Interpretation du francais (R1) : vecteurs P1-P2 (parsing pur) + I1-I2
// (orchestration + confirmation bloquante). A SEC.
//
// Une automatisation se cree en DEUX temps : (1) l'IA interprete le texte libre
// et propose horaire + mission + agents ; (2) l'utilisateur CONFIRME, et
// SEULEMENT ALORS createAutomation ecrit. interpret NE CREE RIEN : la
// confirmation est bloquante par CONSTRUCTION (deux verbes distincts).
//
// Le vrai parse passe par query() headless (0 session agent) et n'est pas
// unit-testable ; il est INJECTE ici par un faux deterministe. Ce qui est
// teste : l'orchestration, la validation de l'horaire, et le fait qu'interpret
// n'ecrit jamais.
//
// Usage : node test-interpret.mjs
//   Falsif : ROSTER_SABOTAGE=automation-interpret-auto-create node test-interpret.mjs
//            ROSTER_SABOTAGE=automation-interpret-force-valide node test-interpret.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  interpreterTexte,
  construirePrompt,
  parseReponseLLM,
} from "./src/rituals/interpret.mjs";
import { listAutomations } from "./src/rituals/automations.mjs";

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-interpret-"));
let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

// ---------- P1 : le prompt embarque le texte et demande le bon JSON ----------
{
  const texte = "toutes les 30 minutes, resume les news tech";
  const p = construirePrompt(texte);
  check(p.includes(texte), "P1: le prompt embarque le texte de l'utilisateur");
  check(/json/i.test(p), "P1: il demande une sortie JSON");
  check(/schedule/i.test(p), "P1: il demande le champ schedule (l'horaire)");
}

// ---------- P2 : le JSON est extrait malgre la prose autour ----------
{
  const raw =
    'Voici mon analyse.\n{"schedule":{"type":"interval","every_minutes":30},' +
    '"horaire_humain":"toutes les 30 minutes"}\nJ\'espere que ca aide.';
  const o = parseReponseLLM(raw);
  check(o.schedule.type === "interval", "P2: JSON extrait malgre le texte autour");
  check(o.schedule.every_minutes === 30, "P2: valeurs preservees");
  check(o.horaire_humain === "toutes les 30 minutes", "P2: libelle humain preserve");
}

// ---------- I1 : interpret NE CREE RIEN (confirmation bloquante) ----------
// Levier : automation-interpret-auto-create (interpret cree sans confirmation).
{
  const texte = "toutes les 30 min, resume les news tech";
  const parse = async () => ({
    schedule: { type: "interval", every_minutes: 30 },
    horaire_humain: "toutes les 30 minutes",
  });
  const r = await interpreterTexte(WS, { texte, agents: ["jarvis"] }, { parse });
  check(r.ok === true, "I1: interpretation valide -> ok");
  check(r.interpretation.mission === texte, "I1: la mission reste le TEXTE LIBRE");
  check(r.interpretation.schedule.every_minutes === 30, "I1: l'horaire est extrait du texte");
  check(
    JSON.stringify(r.interpretation.agents) === JSON.stringify(["jarvis"]),
    "I1: les agents viennent du multi-select, JAMAIS du texte"
  );
  check(
    listAutomations(WS).length === 0,
    "I1: RIEN n'est cree - la confirmation est bloquante (interpret n'ecrit pas)"
  );
}

// ---------- I2 : un horaire invalide bloque, il ne s'offre pas a confirmer ----
// Levier : automation-interpret-force-valide (un horaire illisible passe pour valide).
{
  const parse = async () => ({
    schedule: { type: "interval", every_minutes: 3 }, // sous le plancher 15 min
    horaire_humain: "toutes les 3 minutes",
  });
  const r = await interpreterTexte(WS, { texte: "toutes les 3 min, spam", agents: ["jarvis"] }, { parse });
  check(r.ok === false, "I2: un horaire invalide/illisible -> ok:false, la confirmation ne s'offre pas");
  check(
    typeof r.raison === "string" && r.raison.length > 0,
    "I2: la raison est DITE (jamais un echec muet - meme exigence que capacitesEffort)"
  );
  check(listAutomations(WS).length === 0, "I2: et rien n'est cree");
}

fs.rmSync(WS, { recursive: true, force: true });
console.log(
  failures === 0 ? "\nINTERPRETATION : P1-P2 + I1-I2 = PASS" : `\nINTERPRETATION : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
