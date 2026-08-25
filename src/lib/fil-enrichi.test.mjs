// Fil enrichi (Lot 6) : ce que le fil montre EN DIRECT quand l'agent travaille -
// "réfléchit" (busy sans outil), l'outil courant, les commandes bash en cours,
// et la durée du tour. Toute la logique dérivable est PURE et node-testable ; la
// mise à l'heure "en direct" (les durées) est faite au rendu avec l'horloge.
//
// DEUX GARANTIES :
//  - "réfléchit" ne s'affiche QUE si l'agent travaille vraiment sans outil en
//    cours. Le levier reflechit-ment (injecté, uiSabotage étant localStorage-only)
//    le montre à tort -> le vecteur rougit.
//  - la durée du tour n'est JAMAIS gonflée : elle n'utilise le dernier message
//    user comme début QUE s'il est vraiment la frontière du tour busy courant ;
//    sinon NonMesure (pas de durée). Une durée périmée est un faux-vert.

import { test } from "node:test";
import assert from "node:assert/strict";
import { activiteEnCours, debutTourValide } from "./fil-enrichi.mjs";

const OUTIL = { name: "Bash", id: "t1", started_at: "2026-08-25T20:00:00.000Z" };
const SHELL = { id: "s1", command: "pnpm test", started_at: "2026-08-25T20:00:01.000Z" };

// ---- activiteEnCours : "réfléchit" ----

test("busy SANS outil courant -> réfléchit", () => {
  const a = activiteEnCours({ busy: true, current_tool: null, shells: { running: [] } });
  assert.equal(a.reflechit, true);
  assert.equal(a.busy, true);
  assert.equal(a.outil, null);
});

test("busy AVEC un outil courant -> pas réfléchit (il agit, il ne pense pas dans le vide)", () => {
  const a = activiteEnCours({ busy: true, current_tool: OUTIL, shells: { running: [] } });
  assert.equal(a.reflechit, false);
  assert.deepEqual(a.outil, OUTIL);
});

test("au repos -> pas réfléchit, aucune activité fabriquée", () => {
  const a = activiteEnCours({ busy: false, current_tool: null, shells: { running: [] } });
  assert.equal(a.reflechit, false);
  assert.equal(a.busy, false);
});

test("commandes bash en cours exposées telles quelles (running)", () => {
  const a = activiteEnCours({ busy: true, current_tool: OUTIL, shells: { running: [SHELL] } });
  assert.equal(a.shells.length, 1);
  assert.equal(a.shells[0].command, "pnpm test");
});

test("observed absent -> tout vide, rien fabriqué", () => {
  const a = activiteEnCours(undefined);
  assert.equal(a.busy, false);
  assert.equal(a.reflechit, false);
  assert.deepEqual(a.shells, []);
});

test("FALSIFICATION reflechit-ment : sous levier, réfléchit affiché à tort", () => {
  const idle = { busy: false, current_tool: null, shells: { running: [] } };
  const honnete = activiteEnCours(idle);
  const sabote = activiteEnCours(idle, { sabote: true });
  assert.equal(honnete.reflechit, false);
  assert.equal(sabote.reflechit, true); // ment : réfléchit alors que l'agent est au repos
  // et même avec un outil courant, le levier ment
  assert.equal(activiteEnCours({ busy: true, current_tool: OUTIL, shells: { running: [] } }, { sabote: true }).reflechit, true);
});

// ---- debutTourValide : garde anti faux-vert sur la durée du tour ----

const U = (at) => ({ role: "user", text: "q", done: true, at });
const A = (at, done) => ({ role: "assistant", text: "r", done, at });

test("dernier message user, réponse en cours -> le user msg EST le début du tour", () => {
  const msgs = [U("2026-08-25T20:00:00.000Z"), A("2026-08-25T20:00:05.000Z", false)];
  assert.equal(debutTourValide(msgs), "2026-08-25T20:00:00.000Z");
});

test("user msg SANS réponse encore -> début du tour = ce user msg", () => {
  const msgs = [U("2026-08-25T20:00:00.000Z")];
  assert.equal(debutTourValide(msgs), "2026-08-25T20:00:00.000Z");
});

test("GARDE : un assistant TERMINÉ après le user msg -> tour fini, busy courant vient d'ailleurs -> null", () => {
  // Le tour déclenché par le user msg s'est terminé (assistant done). Un busy
  // courant est un NOUVEAU tour (bus/agent-agent/cold-start, bulle au Lot 7) :
  // afficher la durée depuis le vieux user msg serait une durée gonflée.
  const msgs = [U("2026-08-25T20:00:00.000Z"), A("2026-08-25T20:00:05.000Z", true)];
  assert.equal(debutTourValide(msgs), null);
});

test("aucun message user -> null (pas de tour mesurable, on ne fabrique pas)", () => {
  assert.equal(debutTourValide([A("2026-08-25T20:00:05.000Z", false)]), null);
  assert.equal(debutTourValide([]), null);
});
