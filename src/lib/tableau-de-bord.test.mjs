import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatDateLongue,
  formatHeureMinute,
  libelleFuseau,
} from "./tableau-de-bord.mjs";

// On construit les instants en heure LOCALE (new Date(annee, moisIndex, ...))
// pour que getDay/getHours refletent la machine ; les tests portent sur la FORME
// rendue, pas sur une valeur de fuseau qui depend de la CI.

test("formatDateLongue : jour en capitales + JJ.MM.AAAA (date de la maquette)", () => {
  // 8 septembre 2026 = mardi (contexte de l'ordre).
  const d = new Date(2026, 8, 8, 8, 40, 0);
  assert.equal(formatDateLongue(d.getTime()), "MARDI 08.09.2026");
});

test("formatDateLongue : jour et mois a un chiffre sont zero-paddes", () => {
  const d = new Date(2026, 0, 3, 12, 0, 0); // 3 janvier 2026
  assert.ok(
    formatDateLongue(d.getTime()).endsWith(" 03.01.2026"),
    "la date doit se terminer par 03.01.2026",
  );
});

test("formatHeureMinute : HH et MM zero-paddes", () => {
  const d = new Date(2026, 8, 8, 8, 5, 0);
  assert.deepEqual(formatHeureMinute(d.getTime()), { hh: "08", mm: "05" });
});

test("formatHeureMinute : midi et minuit ne perdent pas leur forme", () => {
  assert.deepEqual(formatHeureMinute(new Date(2026, 8, 8, 0, 0).getTime()), {
    hh: "00",
    mm: "00",
  });
  assert.deepEqual(formatHeureMinute(new Date(2026, 8, 8, 12, 0).getTime()), {
    hh: "12",
    mm: "00",
  });
});

test("libelleFuseau : forme PARIS · UTC(+/-)h, offset derive de la machine", () => {
  const s = libelleFuseau(Date.now());
  assert.match(
    s,
    /^PARIS · UTC[+-]\d{1,2}(:\d{2})?$/,
    `forme inattendue : ${s}`,
  );
});

test("libelleFuseau : la ville est un parametre (placeholder remplacable)", () => {
  assert.ok(libelleFuseau(Date.now(), "LONDRES").startsWith("LONDRES · UTC"));
});
