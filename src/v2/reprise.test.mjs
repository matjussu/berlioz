import test from "node:test";
import assert from "node:assert/strict";
import { suivreVersion } from "./reprise.ts";

test("la page est périmée quand le service change de version ou de commit, et plus s'il y revient", () => {
  const perimee = suivreVersion();
  assert.equal(perimee({ version: "1", commit: "a" }), false);
  assert.equal(perimee({ version: "1", commit: "a" }), false, "le même service, redémarré");
  assert.equal(perimee({ version: "1", commit: "b" }), true);
  assert.equal(perimee({ version: "1", commit: "a" }), false, "la mise à jour a échoué, l'ancienne est revenue");
  assert.equal(perimee({ version: "2", commit: "a" }), true);
  assert.equal(suivreVersion()({ version: "2", commit: "b" }), false, "une page rechargée repart de la version du moment");
});

test("sans commit, depuis les sources, seule la version compte", () => {
  const perimee = suivreVersion();
  assert.equal(perimee({ version: "1" }), false);
  assert.equal(perimee({ version: "1", commit: null }), false);
});
