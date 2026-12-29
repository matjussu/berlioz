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

test("un arrêt se dit une fois, avec sa raison et sa reprise", () => {
  const limite = (plus) => a("interrompu", null, { cause: "limite-usage", erreur: "Usage limit reached.", reprise_prevue: null, ...plus });
  const reprise_prevue = new Date(2026, 11, 29, 21, 42).toISOString();
  const premiere = limite({ expliquee: false }), seconde = limite({ expliquee: true, reprise_prevue });
  assert.deepEqual(nouvelles([a("travaille")], [premiere]), []);
  assert.deepEqual(nouvelles([premiere], [seconde]), ["boutique-1 stopped. Usage limit reached. Resumes at 21:42."]);
  assert.deepEqual(nouvelles([seconde], [seconde]), []);
  assert.deepEqual(nouvelles([seconde], [limite({ expliquee: true })]), []);
  assert.deepEqual(nouvelles([limite({ expliquee: true })], [seconde]), ["boutique-1: Resumes at 21:42."]);
});

test("un essai raté ne se redit pas ; le renoncement, si", () => {
  const panne = (essai, erreur = "Claude can't be reached.") => a("interrompu", null, { cause: "fournisseur", erreur, reprise_prevue: essai && new Date(2026, 11, 29, 12, 5).toISOString(), essai, essais: essai && 3, expliquee: true });
  assert.deepEqual(nouvelles([a("travaille")], [panne(1)]), ["boutique-1 stopped. Claude can't be reached. Try 1 of 3 at 12:05."]);
  assert.deepEqual(nouvelles([a("travaille")], [panne(2)]), []);
  assert.deepEqual(nouvelles([a("travaille")], [panne(null, "Berlioz stopped trying.")]), ["boutique-1 stopped. Berlioz stopped trying."]);
});
