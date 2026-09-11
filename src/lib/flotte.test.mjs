// LA FLOTTE DE L'ACCUEIL, sous node - refonte V7, lot 1c.
//
// La garantie : la ligne d'un agent dit son etat REEL, et un agent arrete n'a
// jamais l'air disponible. Levier (ROSTER_SABOTAGE, injecte ici) :
//   flotte-arret-muet  -> F1 ROUGIT (un arrete est dessine au repos)
// Les autres tests jugent la forme ; ils restent verts dessous.

import test from "node:test";
import assert from "node:assert/strict";
import { FENETRE_MIN, etatLigne, traceur, droiteLigne, transitionLigne, traitsSismo } from "./flotte.mjs";

const actifs = new Set((process.env.ROSTER_SABOTAGE ?? "").split(",").map((s) => s.trim()));
const sabote = actifs.has("flotte-arret-muet");

// La forme REELLE d'un AgentStatus (agentHost.ts), reduite aux champs lus.
const agent = (status, extra = {}) => ({ slug: "a", name: "A", status, started_at: null, stopped_at: null, ...extra });

test("F1 - l'etat de ligne suit le statut reel, et un arrete ne passe jamais pour disponible", () => {
  const o = { sabote };
  assert.equal(etatLigne(agent("working"), o), "en-cours");
  assert.equal(etatLigne(agent("idle"), o), "repos");
  assert.equal(etatLigne(agent("starting"), o), "demarrage");
  assert.equal(etatLigne(agent("stopped"), o), "arrete", "un agent arrete a sa prise debranchee");
  assert.equal(etatLigne(agent("error"), o), "arrete");
  assert.equal(etatLigne(agent("stopped", { suspendu: { raison: "manuel" } }), o), "endormi");
  assert.equal(etatLigne(agent("stopped", { enFile: { position: 2 } }), o), "en-file");
  assert.equal(etatLigne(null, o), null);
});

test("F2 - une demande qui attend passe devant tout, et seul l'etat en cours ondule", () => {
  assert.equal(etatLigne(agent("working"), { demandes: 1 }), "attente");
  assert.equal(etatLigne(agent("idle"), { demandes: 2 }), "attente");
  assert.equal(traceur("en-cours"), "onde");
  assert.equal(traceur("attente"), "pouls");
  assert.equal(traceur("arrete"), "coupe");
  assert.equal(traceur("endormi"), "veille");
  for (const e of ["repos", "demarrage", "en-file", null]) assert.equal(traceur(e), null, `${e} n'a pas de traceur`);
});

test("F3 - la colonne de droite : jetons mesures, depuis ou arret, jamais invente", () => {
  const obs = { usage: { input_tokens: 120_000, output_tokens: 8_000 } };
  const vivant = droiteLigne(agent("working", { started_at: "2026-09-11T08:00:00.000Z" }), obs, "en-cours");
  assert.deepEqual(vivant, { jetons: 128_000, depuis: "2026-09-11T08:00:00.000Z", arret: null, arrete: false });
  const coupe = droiteLigne(agent("stopped", { started_at: "x", stopped_at: "2026-09-11T07:40:00.000Z" }), obs, "arrete");
  assert.deepEqual(coupe, { jetons: 128_000, depuis: null, arret: "2026-09-11T07:40:00.000Z", arrete: true });
  assert.equal(droiteLigne(agent("stopped"), null, "arrete").arret, null, "un arret sans heure mesuree reste sans heure");
  assert.equal(droiteLigne(agent("idle"), undefined, "repos").jetons, null, "aucun usage mesure : null, pas zero");
});

test("F4 - les transitions : debranche a l'arret, rebranche au reveil, rien d'autre", () => {
  assert.equal(transitionLigne("repos", "arrete"), "debranche");
  assert.equal(transitionLigne("en-cours", "endormi"), "debranche");
  assert.equal(transitionLigne("arrete", "demarrage"), "rebranche");
  assert.equal(transitionLigne("endormi", "repos"), "rebranche");
  assert.equal(transitionLigne("repos", "en-cours"), null);
  assert.equal(transitionLigne("en-cours", "attente"), null);
  assert.equal(transitionLigne("arrete", "arrete"), null);
  assert.equal(transitionLigne(null, "arrete"), null, "au premier rendu, rien ne se debranche");
});

test("F5 - les traits du sismographe : la fenetre, et le non-mesure distinct du vide", () => {
  const fin = Date.parse("2026-09-11T09:00:00.000Z");
  const a = (s) => new Date(fin - s * 1000).toISOString();
  const traits = traitsSismo({ mesure: true, entrees: [{ at: a(700), sens: "lecture" }, { at: a(300), sens: "ecriture" }, { at: a(0), sens: "delegation" }] }, fin);
  assert.deepEqual(traits, [{ x: 50, sens: "ecriture" }, { x: 100, sens: "delegation" }], "l'appel d'il y a 700 s est hors des dix minutes");
  assert.deepEqual(traitsSismo({ mesure: true, entrees: [] }, fin), [], "mesure et vide : aucun trait");
  assert.equal(traitsSismo({ mesure: false, entrees: [] }, fin), null, "non mesure : null");
  assert.equal(FENETRE_MIN, 10);
});
