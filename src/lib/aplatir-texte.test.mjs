import { test } from "node:test";
import assert from "node:assert/strict";
import { aplatirTexte, normaliserPourComparaison } from "./aplatir-texte.mjs";

test("aplatir : concatene le texte des feuilles, blocs separes par un saut de ligne", () => {
  const value = [
    {
      type: "p",
      children: [
        { text: "Aller sur " },
        { type: "a", url: "https://x", children: [{ text: "le site" }] },
        { text: " puis " },
        { text: "Admin", bold: true },
      ],
    },
    { type: "p", children: [{ text: "Fin." }] },
  ];
  assert.equal(aplatirTexte(value), "Aller sur le site puis Admin\nFin.");
});

test("aplatir : un passage RENDU traversant lien + gras + italique s'y retrouve (le bug du 1c)", () => {
  const value = [
    {
      type: "p",
      children: [
        { type: "a", url: "u", children: [{ text: "analytics.google.com" }] },
        { text: " -> " },
        { text: "Admin", bold: true },
        { text: " -> " },
        { text: "reglages", italic: true },
      ],
    },
  ];
  const plat = aplatirTexte(value);
  assert.ok(
    plat.includes("analytics.google.com -> Admin -> reglages"),
    "le texte rendu du passage est present (la ou le markdown brut ne l'aurait pas)",
  );
});

test("normaliser : NBSP et blancs multiples -> un espace, trim", () => {
  assert.equal(normaliserPourComparaison("a  b\n  c "), "a b c");
});

test("comparaison normalisee des deux cotes : includes tient malgre les espaces", () => {
  const rendu = normaliserPourComparaison("le  site -> Admin");
  const passage = normaliserPourComparaison("le site -> Admin");
  assert.ok(rendu.includes(passage));
});
