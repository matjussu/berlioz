// TEMOIN G2 : la naissance de regles durables est RETIREE (Option B, 04/09).
//
// Propriete prouvee : decider une demande avec scope:"always" - le geste qui,
// AVANT, creait une regle durable persistee - ne cree plus AUCUN allowrules.json,
// et re-demander la meme action la remet TOUJOURS en file (aucune auto-approbation).
//
// FALSIFICATION PAR REJEU (regle 9, feedback_falsify_by_replay_on_faulty_commit) :
// il n'y a PAS de levier de sabotage pour une SUPPRESSION - un levier synthetique
// prouverait autre chose. La preuve est le REJEU de CE MEME test sur le commit
// d'avant retrait (85a56ff) : la-bas, scope:"always" creait la regle et la
// re-demande etait auto-approuvee, donc les temoins G2b/G2c DOIVENT rougir.
// Sur la branche de retrait, ils verdissent. Le vert seul ne prouve rien ; c'est
// le couple rouge@85a56ff / vert@branche qui prouve.
//
// Ce test lit le DISQUE (allowrules.json), jamais une methode du hub : hub.readRules
// n'existe plus sur la branche de retrait, mais le test doit tourner sur les DEUX
// versions du moteur pour que le rejeu soit possible.
//
// Usage : node test-regle-durable-retiree.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ApprovalHub } from "./src/approval/hub.mjs";

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-g2-"));
const AGENT = "agent-test";
fs.mkdirSync(path.join(WS, "agents", AGENT), { recursive: true });
const ALLOWRULES = path.join(WS, "agents", AGENT, "allowrules.json");

const hub = new ApprovalHub({
  dir: path.join(WS, "services", "hub"),
  workspaceDir: WS,
  bus: { publish: () => {} },
  publishInternal: () => {},
  emit: () => {},
});

// Cible choisie pour que la regle qu'AURAIT engendree scope:always
// ("Bash(railway redeploy:*)") matche la re-demande : sans cela, le temoin G2c
// ne rougirait pas sur 85a56ff pour la bonne raison (la regle existe mais ne
// couvre pas la 2e demande) - un faux vert cote falsification.
const DEMANDE = {
  agent: AGENT,
  tool: "Bash",
  target: "railway redeploy --service api",
  title: "redeploiement",
  risk: "low",
};

try {
  // G2a : sans regle, la demande part en file (vrai sur les deux versions).
  const d1 = hub.request({ ...DEMANDE });
  check(
    d1.auto !== true && Boolean(d1.approval_id),
    "G2a: sans regle, la demande part en file"
  );

  // On decide scope:"always" - le geste qui, sur 85a56ff, creait la regle durable.
  hub.decide({ approval_id: d1.approval_id, decision: "approved", by: "ui", scope: "always" });

  // G2b : TEMOIN CENTRAL. Aucun allowrules.json n'existe sur le disque.
  //   -> vert sur la branche (le bloc scope:always est retire).
  //   -> ROUGE sur 85a56ff (decide scope:always ecrivait le fichier).
  check(
    !fs.existsSync(ALLOWRULES),
    "G2b: decide scope:always ne cree AUCUN allowrules.json (naissance retiree)"
  );

  // G2c : L'EFFET. Re-demander la meme action la remet en file, jamais auto-approuvee.
  //   -> vert sur la branche (hub.request ne lit plus de regle).
  //   -> ROUGE sur 85a56ff (la regle nee au-dessus auto-approuvait cette demande).
  const d2 = hub.request({ ...DEMANDE });
  check(
    d2.auto !== true && Boolean(d2.approval_id),
    "G2c: la meme action est de NOUVEAU demandee - aucune regle durable ne l'auto-approuve"
  );
} finally {
  fs.rmSync(WS, { recursive: true, force: true });
}

console.log(echecs === 0 ? "\nTOUT VERT" : `\n${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
