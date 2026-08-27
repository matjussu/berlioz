// Vecteur SURFACAGE BACKLOG AU BOOT (a sec). Le planning derive du backlog que
// chaque agent POUSSE (backlog_push -> IPC backlog-out -> projection). Pour qu'un
// agent HEBERGE pousse, encore faut-il qu'il SACHE qu'il doit le faire a son
// demarrage : cette connaissance est surfacee dans son prompt systeme
// (CAPACITES_NATIVES_BERLIOZ, agent-child.mjs), au meme titre que bus_publish et
// arbitrage_poser. Sans la ligne, l'outil existe et personne ne sait qu'il
// existe - et la colonne Backlog reste vide (le defaut d'origine).
//
// A SEC grace a buildSessionOptions (fonction pure) : prouver que la ligne
// atteint les options de session ne coute pas une session. Ce que ce vecteur
// N'ETABLIT PAS, et il faut le dire (regle 13) : qu'un agent heberge REEL pousse
// EFFECTIVEMENT au boot. Cette preuve LIVE est differee au premier agent heberge
// (actee avec Matteo le 27/08). Le chemin IPC backlog-out -> poserInstantane ->
// planning est deja couvert a sec par test-porte-backlog.mjs ; ce vecteur ne le
// rejoue pas.
//
// GARDE ANTI-PREUVE-DEGENEREE : le decor prouve d'abord qu'il porte quelque
// chose (append non vide, ligne backlog non triviale). Un jeton vide serait
// trouve dans n'importe quel texte et le vecteur passerait au vert sans rien
// prouver - le digest de la chaine vide du 20/07.
//
// Usage : node test-backlog-surface.mjs
//   ROSTER_SABOTAGE=backlog-boot-non-surface -> ROUGE (S2 : la ligne backlog disparait)
//   (S1, les surfacages voisins + l'identite, RESTENT VERTS sous le levier :
//    c'est ce qui rend le rouge de S2 attribuable au seul retrait de backlog_push)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildSessionOptions, CAPACITES_NATIVES_BERLIOZ } from "./src/agent-child.mjs";

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

const base = {
  mySlug: "nora",
  peerLine: "aucun autre agent sur le bus pour l'instant.",
  tools: ["Read"],
  busServer: {},
  preToolUseGate: () => {},
  buildEnv: () => ({}),
  onStderr: () => {},
};

const RACINE = fs.mkdtempSync(path.join(os.tmpdir(), "backlog-surface-"));

// Le surfacage EXACT vient du catalogue (source unique) : le vecteur ne recopie
// pas la phrase, il la LIT la ou elle est definie. Une derive de formulation ne
// peut donc pas faire diverger le test de la production en silence.
const entreeBacklog = CAPACITES_NATIVES_BERLIOZ.find((c) => c.cle === "backlog_push");
const ligneBusPublish = CAPACITES_NATIVES_BERLIOZ.find((c) => c.cle === "bus_publish")?.surface;
const ligneArbitrage = CAPACITES_NATIVES_BERLIOZ.find((c) => c.cle === "arbitrage_poser")?.surface;

try {
  const agentDir = path.join(RACINE, "sans-memoire");
  fs.mkdirSync(agentDir, { recursive: true });
  const append = buildSessionOptions({ ...base, agentDir }).systemPrompt.append;

  // ---------- DECOR : la mesure porte sur quelque chose ----------
  check(typeof append === "string" && append.length > 0, "DECOR: l'append de session n'est pas vide");
  check(
    Boolean(entreeBacklog) &&
      typeof entreeBacklog.surface === "string" &&
      entreeBacklog.surface.length > 40,
    "DECOR: le catalogue porte une entree backlog_push a la ligne non triviale"
  );
  check(
    entreeBacklog?.levierFalsif === "backlog-boot-non-surface",
    "DECOR: l'entree backlog_push declare son levier de falsification"
  );
  check(
    Boolean(ligneBusPublish) && Boolean(ligneArbitrage),
    "DECOR: les surfacages voisins (bus_publish, arbitrage_poser) existent au catalogue"
  );

  // ---------- S1 : les surfacages VOISINS + l'identite sont dans l'append ------
  // RESTENT VERTS sous le levier backlog-boot-non-surface (qui ne retire QUE la
  // ligne backlog). C'est ce qui rend le rouge de S2 attribuable au seul retrait
  // de backlog_push, et non a une panne globale de l'assemblage du prompt.
  check(append.includes(ligneBusPublish), "S1: le surfacage bus_publish est dans le prompt systeme (vert sous levier)");
  check(append.includes(ligneArbitrage), "S1: le surfacage arbitrage_poser est dans le prompt systeme (vert sous levier)");
  check(append.includes('Tu es l\'agent "nora"'), "S1: l'identite d'agent est preservee (contrat inchange)");

  // ---------- S2 : le surfacage backlog_push est dans l'append ----------
  // FALSIFIABLE : sous ROSTER_SABOTAGE=backlog-boot-non-surface, la ligne est
  // retiree de l'assemblage -> ces deux controles ROUGISSENT. C'est la garantie
  // que ce vecteur porte, et la seule que le levier casse.
  check(
    append.includes("backlog_push"),
    "S2: l'outil backlog_push est nomme dans le prompt systeme (FAUX sous backlog-boot-non-surface)"
  );
  check(
    append.includes(entreeBacklog.surface),
    "S2: la ligne EXACTE de surfacage backlog_push (catalogue) est dans le prompt (ABSENTE sous backlog-boot-non-surface)"
  );
} finally {
  fs.rmSync(RACINE, { recursive: true, force: true });
}

console.log(
  echecs === 0
    ? "\nSURFACAGE BACKLOG AU BOOT : tout est vert (a sec)"
    : `\nSURFACAGE BACKLOG AU BOOT : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
