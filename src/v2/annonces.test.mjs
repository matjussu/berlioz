import assert from "node:assert/strict";
import { test } from "node:test";
import { nouvelles as lues } from "./annonces.ts";

const a = (etat, question = null, interruption = null) => ({ nom: "boutique-1", etat, question, interruption });
const midi = new Date(2026, 11, 29, 12, 0).getTime();
const nouvelles = (avant, apres) => lues(avant, apres, midi);

test("rien n'est annoncé au premier regard, ni pour un agent qui n'a pas changé", () => {
  assert.deepEqual(nouvelles(null, [a("t-attend", "On y va ?")]), []);
  assert.deepEqual(nouvelles([a("t-attend", "On y va ?")], [a("t-attend", "On y va ?")]), []);
  assert.deepEqual(nouvelles([a("travaille")], [a("libre")]), []);
});

test("une question neuve et un arrêt sont annoncés, une fois", () => {
  assert.deepEqual(nouvelles([a("travaille")], [a("t-attend", "On y va ?")]), ["boutique-1 is waiting for you. On y va ?"]);
  assert.deepEqual(nouvelles([a("t-attend", "On y va ?")], [a("t-attend", "Sûr ?")]), ["boutique-1 is waiting for you. Sûr ?"]);
  assert.deepEqual(nouvelles([a("travaille")], [a("interrompu")]), ["boutique-1 stopped."]);
});

test("un arrêt dit sa raison, et l'heure de reprise quand elle arrive", () => {
  const limite = (reprise_prevue) => a("interrompu", null, { cause: "limite-usage", erreur: "Usage limit reached.", reprise_prevue });
  const prevue = new Date(2026, 11, 29, 21, 42).toISOString();
  assert.deepEqual(nouvelles([a("travaille")], [limite(null)]), ["boutique-1 stopped. Usage limit reached."]);
  assert.deepEqual(nouvelles([limite(null)], [limite(prevue)]), ["boutique-1: Resumes at 21:42."]);
  assert.deepEqual(nouvelles([limite(prevue)], [limite(prevue)]), []);
  assert.deepEqual(nouvelles([limite(prevue)], [limite(null)]), []);
  assert.deepEqual(nouvelles([a("travaille")], [limite(prevue)]), ["boutique-1 stopped. Usage limit reached. Resumes at 21:42."]);
});
