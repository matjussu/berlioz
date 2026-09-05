import { test } from "node:test";
import assert from "node:assert/strict";
import { extraireContexte } from "./commentaire-contexte.mjs";

test("bloc court : rend le bloc entier (normalise)", () => {
  assert.equal(extraireContexte("Une   phrase\ncourte.", "phrase"), "Une phrase courte.");
});

test("bloc long, passage present : fenetre centree, contient le passage, bornee par ...", () => {
  const bloc = "A".repeat(300) + " CIBLE " + "B".repeat(300);
  const ctx = extraireContexte(bloc, "CIBLE", 100);
  assert.ok(ctx.includes("CIBLE"), "contient le passage");
  assert.ok(ctx.startsWith("...") && ctx.endsWith("..."), "tronque des deux cotes");
  assert.ok(ctx.length <= 100 + 8, "reste dans la borne (+ marqueurs)");
});

test("bloc long, passage absent : debut tronque avec ...", () => {
  const bloc = "X".repeat(400);
  const ctx = extraireContexte(bloc, "introuvable", 100);
  assert.ok(ctx.endsWith("..."));
  assert.ok(ctx.length <= 103);
});

test("passage en fin de bloc long : pas de ... a droite", () => {
  const bloc = "Z".repeat(300) + " FIN";
  const ctx = extraireContexte(bloc, "FIN", 80);
  assert.ok(ctx.includes("FIN"));
  assert.ok(!ctx.endsWith("..."), "le cote droit n'est pas tronque");
});

test("entrees vides : ne casse pas", () => {
  assert.equal(extraireContexte("", ""), "");
  assert.equal(extraireContexte(undefined, undefined), "");
});
