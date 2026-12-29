import assert from "node:assert/strict";
import test from "node:test";
import { aQui, dernierPassage, enChamps, lireChamps, phraseDe, quand, rendezVous } from "./horaire.ts";

test("quand : les trois formes d'horaire se disent en clair", () => {
  assert.equal(quand({ type: "interval", minutes: 30 }), "Every 30 minutes");
  assert.equal(quand({ type: "interval", minutes: 60 }), "Every hour");
  assert.equal(quand({ type: "interval", minutes: 180 }), "Every 3 hours");
  assert.equal(quand({ type: "daily", heure: "09:00" }), "Every day at 09:00");
  assert.equal(quand({ type: "weekly", jours: ["ven", "lun", "mar", "mer", "jeu"], heure: "08:30" }), "Monday to Friday at 08:30");
  assert.equal(quand({ type: "weekly", jours: ["dim", "mar", "jeu"], heure: "18:05" }), "Every Tuesday, Thursday and Sunday at 18:05");
  assert.equal(quand({ type: "weekly", jours: ["sam"], heure: "00:00" }), "Every Saturday at 00:00");
});

test("les champs rendent ce qu'ils ont reçu", () => {
  for (const [horaire, cible] of [
    [{ type: "interval", minutes: 45 }, { agent: "research" }],
    [{ type: "daily", heure: "07:15" }, { nouvel_agent: { projet: "shop" } }],
    [{ type: "weekly", jours: ["lun", "jeu"], heure: "08:30" }, { nouvel_agent: { projet: null } }],
  ]) {
    assert.deepEqual(lireChamps(enChamps(horaire, cible, " Go. ")), { horaire, cible, texte: "Go." });
  }
});

test("ce qui manque se dit, et rien ne se devine", () => {
  assert.match(lireChamps(enChamps(null, null, "Go.")).manque, /when/, "aucune forme n'est choisie à la place de l'utilisateur");
  assert.match(lireChamps({ ...enChamps(null, null, "Go."), type: "daily" }).manque, /time/);
  assert.match(lireChamps(enChamps({ type: "daily", heure: "08:00" }, null, "Go.")).manque, /who/);
  const c = enChamps({ type: "daily", heure: "08:00" }, { agent: "research" }, "Go.");
  assert.match(lireChamps({ ...c, type: "interval", minutes: "5" }).manque, /15 minutes/);
  assert.match(lireChamps({ ...c, type: "interval", minutes: "" }).manque, /15 minutes/);
  assert.match(lireChamps({ ...c, type: "weekly", jours: [] }).manque, /one day/);
  assert.match(lireChamps({ ...c, texte: "  " }).manque, /text/);
});

test("une automatisation corrigée a une phrase qui dit vrai", () => {
  assert.equal(phraseDe({ horaire: { type: "daily", heure: "09:00" }, cible: { agent: "research" }, texte: "Read the news." }), "Every day at 09:00, to research: Read the news.");
  assert.equal(aQui({ nouvel_agent: { projet: null } }), "a new agent, without a project");
});

test("rendezVous : le jour se dit par rapport à aujourd'hui", () => {
  const t = new Date(2026, 11, 29, 23, 50).getTime();
  const le = (j, h, m) => new Date(2026, 11, j, h, m).toISOString();
  assert.equal(rendezVous(le(29, 8, 30), t), "today at 08:30");
  assert.equal(rendezVous(le(30, 0, 5), t), "tomorrow at 00:05");
  assert.equal(rendezVous(le(28, 18, 0), t), "yesterday at 18:00");
  assert.equal(rendezVous(le(31, 8, 30), t), "Thu 31 Dec at 08:30");
  assert.equal(rendezVous("n'importe quoi", t), "");
});

test("un passage : un texte remis ne se dit jamais réussi", () => {
  const t = new Date(2026, 11, 29, 12, 0).getTime();
  const heure = new Date(2026, 11, 29, 8, 30).toISOString();
  const p = { heure, prevu: heure, reussi: true, pourquoi: null, agent: "research" };
  assert.equal(dernierPassage(undefined, t), "not run yet");
  assert.equal(dernierPassage(p, t), "text delivered to research, today at 08:30");
  assert.equal(dernierPassage({ ...p, prevu: null }, t), "text delivered to research, today at 08:30, started by hand");
  assert.equal(dernierPassage({ ...p, reussi: null, agent: null }, t), "running");
  assert.equal(dernierPassage({ ...p, reussi: false, agent: null }, t), "failed, today at 08:30");
});
