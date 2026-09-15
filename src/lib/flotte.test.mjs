// LA FLOTTE DE L'ACCUEIL, sous node - refonte V7, lot 1c, puis la ligne en pause
// (ordre 2026-09-15-2106, sous-lot 3).
//
// La garantie : la ligne d'un agent dit son etat REEL, un agent en pause n'a jamais
// l'air disponible, et une erreur ne se dessine jamais comme une pause. Levier
// (ROSTER_SABOTAGE, injecte ici) :
//   flotte-arret-muet  -> F1 ROUGIT (un agent en pause est dessine au repos)
// Les autres tests jugent la forme ; ils restent verts dessous.

import test from "node:test";
import assert from "node:assert/strict";
import { ETATS_PAUSE, FENETRE_MIN, etatLigne, traceur, droiteLigne, porteLigne, transitionLigne, traitsSismo } from "./flotte.mjs";

const actifs = new Set((process.env.ROSTER_SABOTAGE ?? "").split(",").map((s) => s.trim()));
const sabote = actifs.has("flotte-arret-muet");

// La forme REELLE d'un AgentStatus (agentHost.ts), reduite aux champs lus.
const agent = (status, extra = {}) => ({ slug: "a", name: "A", status, started_at: null, stopped_at: null, ...extra });

test("F1 - l'etat de ligne suit le statut reel, et un agent en pause ne passe jamais pour disponible", () => {
  const o = { sabote };
  assert.equal(etatLigne(agent("working"), o), "en-cours");
  assert.equal(etatLigne(agent("idle"), o), "repos");
  assert.equal(etatLigne(agent("starting"), o), "demarrage");
  assert.equal(etatLigne(agent("stopped"), o), "arrete", "un agent arrete porte son libelle de pause");
  assert.equal(etatLigne(agent("stopped", { suspendu: { raison: "manuel" } }), o), "endormi");
  assert.equal(etatLigne(agent("error"), o), "erreur");
  assert.equal(etatLigne(agent("stopped", { enFile: { position: 2 } }), o), "en-file");
  assert.equal(etatLigne(null, o), null);
});

test("F1bis - une erreur n'est jamais une pause : statut error vivant, ou sortie en echec", () => {
  assert.equal(etatLigne(agent("error")), "erreur", "statut error vivant");
  assert.equal(etatLigne(agent("stopped", { stopped_at: "2026-09-15T21:00:00.000Z" }), { sante: "dead" }), "erreur", "sortie en echec : health.state dead");
  assert.equal(etatLigne(agent("stopped"), { sante: "stopped" }), "arrete", "une sortie propre est une pause");
  assert.equal(etatLigne(agent("stopped"), { sante: null }), "arrete", "sante non mesuree : la pause, jamais une erreur inventee");
  assert.equal(etatLigne(agent("stopped", { suspendu: { raison: null } }), { sante: "dead" }), "endormi", "le sommeil passe avant la sante, dans l'ordre de statutAffiche");
  assert.equal(etatLigne(agent("idle"), { sante: "error" }), "repos", "un tour en echec sur un agent vivant n'est pas un crash");
  assert.deepEqual([...ETATS_PAUSE], ["arrete", "endormi", "erreur"]);
});

test("F2 - une demande qui attend passe devant tout, et seul l'etat en cours ondule", () => {
  assert.equal(etatLigne(agent("working"), { demandes: 1 }), "attente");
  assert.equal(etatLigne(agent("idle"), { demandes: 2 }), "attente");
  assert.equal(traceur("en-cours"), "onde");
  assert.equal(traceur("attente"), "pouls");
  for (const e of ["repos", "demarrage", "en-file", "arrete", "endormi", "erreur", null]) assert.equal(traceur(e), null, `${e} n'a pas de traceur`);
});

test("F3 - la colonne de droite : jetons et depuis sur une ligne vivante, rien de mesure sur une ligne en pause", () => {
  const obs = { usage: { input_tokens: 120_000, output_tokens: 8_000 } };
  const vivant = droiteLigne(agent("working", { started_at: "2026-09-11T08:00:00.000Z" }), obs, "en-cours");
  assert.deepEqual(vivant, { jetons: 128_000, depuis: "2026-09-11T08:00:00.000Z", pause: false });
  for (const e of ETATS_PAUSE) {
    const d = droiteLigne(agent("stopped", { started_at: "x", stopped_at: "2026-09-11T07:40:00.000Z" }), obs, e);
    assert.equal(d.pause, true, `${e} est une ligne en pause`);
    assert.equal(d.depuis, null, `${e} ne dit pas depuis quand il tourne`);
  }
  assert.equal(droiteLigne(agent("idle"), undefined, "repos").jetons, null, "aucun usage mesure : null, pas zero");
});

test("F3bis - le geste d'une ligne en pause : Reprendre, ou Relancer au rang fort sur une erreur", () => {
  assert.deepEqual(porteLigne("arrete"), { verbe: "Reprendre", fort: false });
  assert.deepEqual(porteLigne("endormi"), { verbe: "Reprendre", fort: false });
  assert.deepEqual(porteLigne("erreur"), { verbe: "Relancer", fort: true });
  for (const e of ["en-cours", "attente", "repos", "demarrage", "en-file", null]) assert.equal(porteLigne(e), null, `${e} n'a pas de geste de reprise`);
});

test("F4 - les transitions : debranche a la pause ou a l'erreur, rebranche au reveil, rien d'autre", () => {
  assert.equal(transitionLigne("repos", "arrete"), "debranche");
  assert.equal(transitionLigne("en-cours", "endormi"), "debranche");
  assert.equal(transitionLigne("en-cours", "erreur"), "debranche", "un crash debranche, comme avant (couplage AgentPane)");
  assert.equal(transitionLigne("arrete", "demarrage"), "rebranche");
  assert.equal(transitionLigne("erreur", "demarrage"), "rebranche");
  assert.equal(transitionLigne("endormi", "repos"), "rebranche");
  assert.equal(transitionLigne("repos", "en-cours"), null);
  assert.equal(transitionLigne("en-cours", "attente"), null);
  assert.equal(transitionLigne("arrete", "erreur"), null, "d'une pause a une erreur : deja coupe");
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
