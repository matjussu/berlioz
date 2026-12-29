import assert from "node:assert/strict";
import test from "node:test";
import { aQui, dernierPassage, enChamps, lireChamps, phraseDe, quand, rendezVous } from "./horaire.ts";

test("quand : les trois formes d'horaire se disent en français", () => {
  assert.equal(quand({ type: "interval", minutes: 30 }), "Toutes les 30 minutes");
  assert.equal(quand({ type: "interval", minutes: 60 }), "Toutes les heures");
  assert.equal(quand({ type: "interval", minutes: 180 }), "Toutes les 3 heures");
  assert.equal(quand({ type: "daily", heure: "09:00" }), "Tous les jours à 9h");
  assert.equal(quand({ type: "weekly", jours: ["ven", "lun", "mar", "mer", "jeu"], heure: "08:30" }), "Du lundi au vendredi à 8h30");
  assert.equal(quand({ type: "weekly", jours: ["dim", "mar", "jeu"], heure: "18:05" }), "Chaque mardi, jeudi et dimanche à 18h05");
  assert.equal(quand({ type: "weekly", jours: ["sam"], heure: "00:00" }), "Chaque samedi à 0h");
});

test("les champs rendent ce qu'ils ont reçu", () => {
  for (const [horaire, cible] of [
    [{ type: "interval", minutes: 45 }, { agent: "vera" }],
    [{ type: "daily", heure: "07:15" }, { nouvel_agent: { projet: "berlioz" } }],
    [{ type: "weekly", jours: ["lun", "jeu"], heure: "08:30" }, { nouvel_agent: { projet: null } }],
  ]) {
    assert.deepEqual(lireChamps(enChamps(horaire, cible, " Va. ")), { horaire, cible, texte: "Va." });
  }
});

test("ce qui manque se dit, et rien ne se devine", () => {
  assert.match(lireChamps(enChamps(null, null, "Va.")).manque, /quand/, "aucune forme n'est choisie à la place de l'utilisateur");
  assert.match(lireChamps({ ...enChamps(null, null, "Va."), type: "daily" }).manque, /heure/);
  assert.match(lireChamps(enChamps({ type: "daily", heure: "08:00" }, null, "Va.")).manque, /à qui/);
  const c = enChamps({ type: "daily", heure: "08:00" }, { agent: "vera" }, "Va.");
  assert.match(lireChamps({ ...c, type: "interval", minutes: "5" }).manque, /15 minutes/);
  assert.match(lireChamps({ ...c, type: "interval", minutes: "" }).manque, /15 minutes/);
  assert.match(lireChamps({ ...c, type: "weekly", jours: [] }).manque, /un jour/);
  assert.match(lireChamps({ ...c, texte: "  " }).manque, /texte/);
});

test("une automatisation corrigée a une phrase qui dit vrai", () => {
  assert.equal(phraseDe({ horaire: { type: "daily", heure: "09:00" }, cible: { agent: "vera" }, texte: "Fais la veille." }), "Tous les jours à 9h, à vera : Fais la veille.");
  assert.equal(aQui({ nouvel_agent: { projet: null } }), "un agent neuf, sans projet");
});

test("rendezVous : le jour se dit par rapport à aujourd'hui", () => {
  const t = new Date(2026, 11, 29, 23, 50).getTime();
  const le = (j, h, m) => new Date(2026, 11, j, h, m).toISOString();
  assert.equal(rendezVous(le(29, 8, 30), t), "aujourd'hui à 8h30");
  assert.equal(rendezVous(le(30, 0, 5), t), "demain à 0h05");
  assert.equal(rendezVous(le(28, 18, 0), t), "hier à 18h");
  assert.equal(rendezVous(le(31, 8, 30), t), "jeudi 31/12 à 8h30");
  assert.equal(rendezVous("n'importe quoi", t), "");
});

test("un passage : un texte remis ne se dit jamais réussi", () => {
  const t = new Date(2026, 11, 29, 12, 0).getTime();
  const heure = new Date(2026, 11, 29, 8, 30).toISOString();
  const p = { heure, prevu: heure, reussi: true, pourquoi: null, agent: "vera" };
  assert.equal(dernierPassage(undefined, t), "pas encore passé");
  assert.equal(dernierPassage(p, t), "texte remis à vera, aujourd'hui à 8h30");
  assert.equal(dernierPassage({ ...p, prevu: null }, t), "texte remis à vera, aujourd'hui à 8h30, lancé à la main");
  assert.equal(dernierPassage({ ...p, reussi: null, agent: null }, t), "en cours");
  assert.equal(dernierPassage({ ...p, reussi: false, agent: null }, t), "abandonné, aujourd'hui à 8h30");
});
