// États fins d'un agent (Lot 5) : distinguer à l'écran Endormi d'Arrêté, et
// rendre l'état cold-start / file d'attente. Le moteur émet déjà les events
// (agent.suspendu / reveille / start-differe) ; ici on teste la LOGIQUE
// d'affichage, pure et node-testable, câblée ensuite au reducer et aux vues.
//
// LA GARANTIE : un agent ENDORMI (suspendu, réveil auto au prochain message) ne
// s'affiche PAS comme ARRÊTÉ (arrêt sans réveil). La distinction est TOUTE la
// valeur du bouton Endormir (C4). Le levier endormi-comme-arrete (injecté, car
// uiSabotage est localStorage-only) confond les deux -> le vecteur rougit.
//
// `statutAffiche` rend une `cle` (endormi / en-file / <statut ordinaire>) et un
// `libelle` UNIQUEMENT pour les états fins ; pour un statut ordinaire c'est
// STATUS_LABEL[cle] côté appelant. On assert donc surtout sur `cle`.

import { test } from "node:test";
import assert from "node:assert/strict";
import { appliquerLifecycle, statutAffiche } from "./etat-agent.mjs";
import { STATUS } from "./status-agent.mjs";

const base = { slug: "main", status: STATUS.STOPPED };

test("agent.suspendu -> Endormi, DISTINCT du statut ordinaire arrêté", () => {
  const a = appliquerLifecycle(base, { event: "agent.suspendu", params: { raison: "idle" } });
  const s = statutAffiche(a);
  assert.equal(s.cle, "endormi");
  assert.equal(s.libelle, "Endormi");
  assert.equal(s.raison, "idle");
  assert.notEqual(s.cle, STATUS.STOPPED); // pas rendu comme un stopped ordinaire
});

test("stopped SANS suspendu -> cle stopped, aucun libellé fin (l'appelant met Arrêté)", () => {
  const s = statutAffiche({ slug: "x", status: STATUS.STOPPED });
  assert.equal(s.cle, STATUS.STOPPED);
  assert.equal(s.libelle, undefined);
});

test("agent.reveille efface l'endormi", () => {
  let a = appliquerLifecycle(base, { event: "agent.suspendu", params: { raison: "idle" } });
  a = appliquerLifecycle(a, { event: "agent.reveille", params: {} });
  assert.equal(a.suspendu, null);
  assert.equal(statutAffiche(a).cle, STATUS.STOPPED);
});

test("agent.start-differe -> En file (cold-start au plafond), avec la position", () => {
  const a = appliquerLifecycle(base, { event: "agent.start-differe", params: { raison: "plafond", file: 3 } });
  const s = statutAffiche(a);
  assert.equal(s.cle, "en-file");
  assert.equal(s.libelle, "En file");
  assert.equal(s.position, 3);
});

test("start-differe efface un endormi (l'agent est requis, plus au repos)", () => {
  let a = appliquerLifecycle(base, { event: "agent.suspendu", params: { raison: "idle" } });
  a = appliquerLifecycle(a, { event: "agent.start-differe", params: { file: 1 } });
  assert.equal(a.suspendu, null);
  assert.ok(a.enFile);
});

test("reveil-differe : pas d'effet sur l'état fin (l'agent reste Endormi)", () => {
  let a = appliquerLifecycle(base, { event: "agent.suspendu", params: { raison: "idle" } });
  a = appliquerLifecycle(a, { event: "agent.reveil-differe", params: { raison: "RAM" } });
  assert.equal(statutAffiche(a).cle, "endormi");
});

test("FALSIFICATION endormi-comme-arrete : sous levier, l'endormi retombe sur stopped ordinaire", () => {
  const a = appliquerLifecycle(base, { event: "agent.suspendu", params: { raison: "idle" } });
  const honnete = statutAffiche(a);
  const sabote = statutAffiche(a, { sabote: true });
  assert.notDeepEqual(honnete, sabote, "le levier doit changer la sortie");
  assert.equal(honnete.cle, "endormi");
  assert.equal(sabote.cle, STATUS.STOPPED); // rendu comme un arrêt ordinaire : la distinction est perdue
  assert.equal(sabote.libelle, undefined);
});

test("drapeau périmé sur agent vivant : ignoré (la garde === STOPPED)", () => {
  const a = { slug: "x", status: STATUS.WORKING, suspendu: { raison: "idle" } };
  assert.equal(statutAffiche(a).cle, STATUS.WORKING);
});
