import assert from "node:assert/strict";
import test from "node:test";
import { heureDe, jourDe, jourMois, jourNomme, plage } from "./dates.ts";

test("une date s'écrit partout de la même façon, l'heure sur 24 heures", () => {
  const d = new Date(2026, 11, 29, 14, 5);
  assert.deepEqual([heureDe(d), jourDe(d), jourNomme(d)], ["14:05", "29 Dec", "Tue 29 Dec"]);
  assert.equal(heureDe(new Date(2026, 0, 1, 0, 0)), "00:00");
  assert.equal(jourMois(3, 13), "3 13", "un mois qui n'existe pas reste en chiffres");
});

test("l'heure d'un événement", () => {
  const [debut, fin] = [new Date(2026, 11, 29, 10, 0).toISOString(), new Date(2026, 11, 29, 11, 0).toISOString()];
  assert.equal(plage({ debut, fin, journee: false }), "10:00-11:00");
  assert.equal(plage({ debut, fin: null, journee: false }), "10:00");
  assert.equal(plage({ debut, fin, journee: true }), "All day");
  assert.equal(plage({ debut: null, fin, journee: false }), "");
});
