// RIDEAU DE CHARGEMENT (lot 0b-2) : la logique d'affichage, pure et node-testable.
//
// LA GARANTIE : le rideau ne dit jamais PRET sans le moteur, et chaque etape
// n'est franchie que par un fait. Le temps seul ne franchit rien - ni le delai
// du quota, qui ne peut sauter aucune des trois premieres etapes, ni la
// minuterie de la maquette, qui n'a plus aucun effet hors levier. Et l'echec
// n'est pas plus facile a declarer que PRET : un host.down seul ne le decide
// pas, il faut que le transport renonce ou tombe apres s'etre ouvert.
//
// LEVIER. `rideau-moteur-muet` remet la minuterie de la maquette (4 x 750 ms).
// Il est lu ici depuis ROSTER_SABOTAGE et INJECTE dans le module pur, comme le
// composant l'injecte depuis localStorage : le levier vit la ou le code
// s'execute (uiSabotage est localStorage-only, donc inerte sous node).
//
//   ROSTER_SABOTAGE=rideau-moteur-muet  -> R1 a R10 et R12 a R14 ROUGISSENT
//
// R11 reste vert sous levier, et c'est voulu : il juge la FORME (quatre etapes,
// leur ordre, leurs libelles), que le levier ne touche pas. Un levier qui
// casserait aussi la forme ne dirait plus ce qu'il casse.

import { test } from "node:test";
import assert from "node:assert/strict";
import { etatRideau, ETAPES, LIBELLES, ATTENTE_QUOTA_MS } from "./rideau.mjs";

const actifs = new Set((process.env.ROSTER_SABOTAGE ?? "").split(",").map((s) => s.trim()));
const sabote = actifs.has("rideau-moteur-muet");

const J = (o = {}) => ({
  transport: false,
  systeme: false,
  inventaire: false,
  quota: false,
  abandon: false,
  chute: false,
  hostDown: null,
  ...o,
});
const T = (o = {}) => ({ delaiQuotaEchu: false, pasMinuterie: 0, ...o });
const etat = (j, t = T()) => etatRideau(J(j), t, { sabote });
const statuts = (e) => Object.fromEntries(e.etapes.map((x) => [x.cle, x.statut]));
// Tout le temps du monde, par les DEUX canaux qui pourraient faire avancer le
// rideau : le delai du quota ET la minuterie de la maquette.
const TOUT_LE_TEMPS = T({ delaiQuotaEchu: true, pasMinuterie: 4 });

// La raison que le transport rend quand aucun pont n'ecoute (agentHost.ts,
// #connecterWs) : c'est elle qui doit etre portee, a l'octet pres.
const RAISON_INJOIGNABLE =
  "moteur injoignable (ws://127.0.0.1:8790). En dev : node sidecar/src/dev-bridge.mjs";

test("R1 - rien recu : le rideau attend, meme si tout le temps du monde s'est ecoule", () => {
  const e = etat({}, TOUT_LE_TEMPS);
  assert.equal(e.issue, "attente");
  assert.deepEqual(statuts(e), {
    connexion: "en-cours",
    systeme: "attente",
    agents: "attente",
    pret: "attente",
  });
});

test("R2 - transport ouvert : CONNEXION franchie, SYSTEME en cours", () => {
  const e = etat({ transport: true });
  assert.equal(e.issue, "attente");
  assert.deepEqual(statuts(e), {
    connexion: "franchie",
    systeme: "en-cours",
    agents: "attente",
    pret: "attente",
  });
});

test("R3 - supervisor.ready : SYSTEME franchie, AGENTS en cours", () => {
  const e = etat({ transport: true, systeme: true });
  assert.deepEqual(statuts(e), {
    connexion: "franchie",
    systeme: "franchie",
    agents: "en-cours",
    pret: "attente",
  });
});

test("R4 - inventaire charge sans verdict de quota : PRET attend, le delai non ecoule", () => {
  const e = etat({ transport: true, systeme: true, inventaire: true });
  assert.equal(e.issue, "attente");
  assert.equal(statuts(e).agents, "franchie");
  assert.equal(statuts(e).pret, "en-cours");
  assert.equal(e.pretParDelai, false);
});

test("R5 - delai declare ecoule sans verdict : PRET, et il le dit", () => {
  const e = etat({ transport: true, systeme: true, inventaire: true }, T({ delaiQuotaEchu: true }));
  assert.equal(e.issue, "pret");
  assert.equal(e.pretParDelai, true);
  assert.ok(e.etapes.every((x) => x.statut === "franchie"));
});

test("R6 - verdict du quota : PRET sans attendre le delai", () => {
  const e = etat({ transport: true, systeme: true, inventaire: true, quota: true });
  assert.equal(e.issue, "pret");
  assert.equal(e.pretParDelai, false);
  assert.equal(e.raison, null);
});

test("R7 - le transport RENONCE avant toute ouverture : ECHEC sur CONNEXION, raison mot pour mot, jamais PRET", () => {
  const e = etat({ abandon: true, hostDown: RAISON_INJOIGNABLE }, TOUT_LE_TEMPS);
  assert.equal(e.issue, "echec");
  assert.equal(e.raison, RAISON_INJOIGNABLE);
  assert.deepEqual(statuts(e), {
    connexion: "echec",
    systeme: "attente",
    agents: "attente",
    pret: "attente",
  });
});

test("R8 - le transport TOMBE apres s'etre ouvert : l'echec porte sur l'etape qui attendait", () => {
  const e = etat({ transport: true, systeme: true, chute: true, hostDown: "transport ferme" });
  assert.equal(e.issue, "echec");
  assert.equal(e.raison, "transport ferme");
  assert.deepEqual(statuts(e), {
    connexion: "franchie",
    systeme: "franchie",
    agents: "echec",
    pret: "attente",
  });
});

test("R9 - une chute APRES PRET ne repeint pas le rideau en echec", () => {
  const e = etat({
    transport: true,
    systeme: true,
    inventaire: true,
    quota: true,
    chute: true,
    hostDown: "transport ferme",
  });
  assert.equal(e.issue, "pret");
  assert.equal(e.raison, null);
});

test("R10 - un fait posterieur prouve les anterieurs", () => {
  // supervisor.ready sans transport observe : il est arrive PAR le transport.
  assert.deepEqual(statuts(etat({ systeme: true })), {
    connexion: "franchie",
    systeme: "franchie",
    agents: "en-cours",
    pret: "attente",
  });
  // L'inventaire seul prouve les trois premieres ; PRET attend encore le quota.
  assert.deepEqual(statuts(etat({ inventaire: true })), {
    connexion: "franchie",
    systeme: "franchie",
    agents: "franchie",
    pret: "en-cours",
  });
});

test("R11 - la forme : quatre etapes, dans l'ordre, avec leurs libelles francais", () => {
  // Une preuve portant sur zero etape passerait tout le reste : on exige le compte.
  const e = etat({});
  assert.equal(e.etapes.length, 4);
  assert.deepEqual(e.etapes.map((x) => x.cle), [...ETAPES]);
  assert.deepEqual(e.etapes.map((x) => x.libelle), ["Connexion", "Système", "Agents", "Prêt"]);
  assert.equal(LIBELLES.pret, "Prêt");
  assert.ok(Number.isFinite(ATTENTE_QUOTA_MS) && ATTENTE_QUOTA_MS > 0);
});

test("R12 - le delai du quota ne saute aucune des trois premieres etapes", () => {
  const e = etat({ transport: true, systeme: true }, T({ delaiQuotaEchu: true }));
  assert.equal(e.issue, "attente");
  assert.equal(statuts(e).agents, "en-cours");
  assert.equal(statuts(e).pret, "attente");
});

test("R13 - une tentative ratee AVANT l'ouverture n'est pas un echec : c'est le reveil de WSL", () => {
  // host.down "transport ferme" emis par l'onclose d'une tentative ratee,
  // pendant que le transport retente. Ni abandon, ni chute : le rideau attend.
  const e = etat({ hostDown: "transport ferme" }, TOUT_LE_TEMPS);
  assert.equal(e.issue, "attente");
  assert.equal(e.raison, null);
  assert.equal(statuts(e).connexion, "en-cours");
});

test("R14 - un host.down reste d'une tentative ratee ne fait pas tomber un transport qui vient de s'ouvrir", () => {
  // Entre l'ouverture et supervisor.ready (qui efface hostDown), l'etat porte
  // encore la raison de la derniere tentative ratee. Ce n'est pas une chute.
  const e = etat({ transport: true, hostDown: "transport ferme" }, TOUT_LE_TEMPS);
  assert.equal(e.issue, "attente");
  assert.equal(statuts(e).connexion, "franchie");
  assert.equal(statuts(e).systeme, "en-cours");
});
