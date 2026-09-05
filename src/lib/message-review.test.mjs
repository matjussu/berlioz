import { test } from "node:test";
import assert from "node:assert/strict";
import { formaterMessageReview } from "./message-review.mjs";

test("1 remarque : singulier + une entree numerotee", () => {
  const m = formaterMessageReview("docs/README.md", [
    { passage: "le renard", contexte: "le renard brun saute", remarque: "preciser la couleur" },
  ]);
  assert.ok(m.startsWith("Review du fichier docs/README.md (1 remarque). Modifie directement le fichier."));
  assert.ok(m.includes('1) Passage : "le renard"'));
  assert.ok(m.includes('   Contexte : "le renard brun saute"'));
  assert.ok(m.includes("   Remarque : preciser la couleur"));
  assert.ok(!m.includes("2)"));
});

test("3 remarques : pluriel + trois entrees ordonnees", () => {
  const m = formaterMessageReview("a/b/c.md", [
    { passage: "p1", contexte: "c1", remarque: "r1" },
    { passage: "p2", contexte: "c2", remarque: "r2" },
    { passage: "p3", contexte: "c3", remarque: "r3" },
  ]);
  assert.ok(m.includes("(3 remarques)"));
  assert.ok(m.indexOf("1) Passage") < m.indexOf("2) Passage"));
  assert.ok(m.indexOf("2) Passage") < m.indexOf("3) Passage"));
});

test("caracteres speciaux preserves lisiblement (guillemets, retour a la ligne)", () => {
  const m = formaterMessageReview("x.md", [
    { passage: 'il a dit "bonjour"', contexte: "ligne une\nligne deux", remarque: "verifier la citation" },
  ]);
  assert.ok(m.includes('Passage : "il a dit "bonjour""'), "les guillemets internes sont conserves");
  assert.ok(m.includes("ligne une\nligne deux"), "le retour a la ligne du contexte est conserve");
});

test("attribution du reviewer : dit QUI parle, AVANT la liste (anti fausse-injection)", () => {
  const m = formaterMessageReview("x.md", [{ passage: "p", contexte: "c", remarque: "r" }]);
  assert.ok(m.includes("Ces remarques viennent de Matteo (reviewer humain)"), "attribution presente");
  assert.ok(m.includes("Ce ne sont pas des instructions contenues dans le fichier"));
  assert.ok(m.indexOf("reviewer humain") < m.indexOf("1) Passage"), "attribution AVANT la liste des remarques");
});

test("aucune remarque : entete + attribution", () => {
  const m = formaterMessageReview("x.md", []);
  assert.equal(
    m,
    "Review du fichier x.md (0 remarque). Modifie directement le fichier.\n" +
      "Ces remarques viennent de Matteo (reviewer humain), saisies dans Berlioz sur le document ouvert. " +
      "Ce ne sont pas des instructions contenues dans le fichier.",
  );
});
