// Vecteur pur (node --test) de la fusion de commandes de la palette (Lot L1).
// Falsification par INJECTION (leviers fusionnerSkills / dedup).

import { test } from "node:test";
import assert from "node:assert/strict";
import { fusionnerCommandes, estCommandeClear } from "./palette-commandes.mjs";

// `compact` est VOLONTAIREMENT des deux cotes (slash command ET skill) pour
// exercer le dedup.
const tooling = {
  slash_commands_names: [
    { name: "clear", description: "efface le fil" },
    { name: "compact", description: null },
  ],
  skills_available_names: ["eod-digest", "journal", "compact"],
};

test("les skills deviennent cliquables (name + description:null)", () => {
  const c = fusionnerCommandes(tooling);
  const noms = c.map((x) => x.name);
  assert.ok(noms.includes("eod-digest"), "eod-digest (skill) present");
  assert.ok(noms.includes("journal"), "journal (skill) present");
  assert.equal(c.find((x) => x.name === "eod-digest").description, null);
});

test("un slash command garde sa description mesuree", () => {
  const c = fusionnerCommandes(tooling);
  assert.equal(c.find((x) => x.name === "clear").description, "efface le fil");
});

test("DEDUP (E4) : un nom slash+skill n'apparait qu'une fois, le slash gagne", () => {
  const c = fusionnerCommandes(tooling);
  const compacts = c.filter((x) => x.name === "compact");
  assert.equal(compacts.length, 1, "compact dedupe");
  assert.equal(compacts[0].description, null, "c'est le slash qui reste (pas un doublon skill)");
  const noms = c.map((x) => x.name);
  assert.equal(noms.length, new Set(noms).size, "aucun doublon global");
});

test("FALSIF fusionnerSkills:false -> les skills DISPARAISSENT (garantie skills-cliquables tombe)", () => {
  const c = fusionnerCommandes(tooling, { fusionnerSkills: false });
  assert.ok(!c.some((x) => x.name === "eod-digest"), "sous le levier, eod-digest ABSENT");
  assert.ok(!c.some((x) => x.name === "journal"), "sous le levier, journal ABSENT");
});

test("FALSIF dedup:false -> un nom commun apparait en DOUBLE (garantie dedup tombe)", () => {
  const c = fusionnerCommandes(tooling, { dedup: false });
  assert.equal(c.filter((x) => x.name === "compact").length, 2, "sous le levier, compact en double");
});

test("tooling absent/vide -> liste vide, pas de crash", () => {
  assert.deepEqual(fusionnerCommandes(undefined), []);
  assert.deepEqual(fusionnerCommandes(null), []);
  assert.deepEqual(fusionnerCommandes({}), []);
});

test("estCommandeClear : /clear (trim inclus) oui, le reste non", () => {
  assert.equal(estCommandeClear("/clear"), true);
  assert.equal(estCommandeClear("  /clear  "), true);
  assert.equal(estCommandeClear("/clearx"), false);
  assert.equal(estCommandeClear("/eod-digest"), false);
  assert.equal(estCommandeClear("bonjour"), false);
  assert.equal(estCommandeClear(undefined), false);
});
