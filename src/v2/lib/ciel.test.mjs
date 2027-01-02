import test from "node:test";
import assert from "node:assert/strict";
import { PALETTES_CIEL, etatCiel, variablesCiel } from "./ciel.ts";

const ETATS = Object.keys(PALETTES_CIEL);

test("les quatre états, à leurs bornes exactes", () => {
  const attendu = { 0: "nuit", 5: "nuit", 6: "aube", 8: "aube", 9: "jour", 17: "jour", 18: "crepuscule", 20: "crepuscule", 21: "nuit", 23: "nuit" };
  for (const [h, e] of Object.entries(attendu)) assert.equal(etatCiel(Number(h)), e, `à ${h} h`);
});

test("chaque ciel pose toutes ses variables, et ses bandes vont jusqu'en bas", () => {
  assert.equal(ETATS.length, 4);
  for (const e of ETATS) {
    const v = variablesCiel(e);
    assert.equal(Object.keys(v).length, 6);
    assert.ok(Object.values(v).every(Boolean), e);
    assert.equal(PALETTES_CIEL[e].bandes.at(-1)[1], 100, e);
  }
});

// Contraste, selon la formule des WCAG.
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const lum = ([r, v, b]) => 0.2126 * lin(r) + 0.7152 * lin(v) + 0.0722 * lin(b);
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test("les puces de date et de fuseau tiennent 4,5:1 sur la bande la plus claire", () => {
  for (const e of ETATS) {
    const { encre, ombreHorloge, bandes } = PALETTES_CIEL[e];
    const claire = bandes.map(([c]) => hex(c)).reduce((m, c) => (lum(c) > lum(m) ? c : m));
    const [r, v, b, a] = ombreHorloge.match(/[\d.]+/g).map(Number);
    const fond = [r, v, b].map((x, i) => claire[i] + a * (x - claire[i]));
    assert.ok(ratio(hex(encre), fond) >= 4.5, `${e} : ${ratio(hex(encre), fond).toFixed(2)}:1`);
  }
});
