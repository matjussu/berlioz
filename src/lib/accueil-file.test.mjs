// TEMOIN : la file d'acceptation reste INVISIBLE sur la home tant qu'aucune
// demande n'attend (call C, nettoyage Accueil 04/09). La home gate les cartes
// de decision sur `fileDApprobation(approvals).length` : ce test prouve les DEUX
// sens, sinon un faux vert « toujours vide » passerait.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileDApprobation } from "./accueil-file.mjs";

test("config PROD (aucun producteur d'approbation) : approvals vide -> file vide -> la home rend Vide/Registre, pas de cartes de decision", () => {
  assert.equal(fileDApprobation({}).length, 0, "{} -> file vide");
  assert.equal(fileDApprobation(null).length, 0, "null (non mesure) -> file vide");
  assert.equal(fileDApprobation(undefined).length, 0, "undefined -> file vide");
});

test("TEMOIN POSITIF (anti-faux-vert) : une demande presente -> file NON vide -> les cartes APPARAITRAIENT", () => {
  const avecUne = { claudette: [{ approval_id: "a-1" }] };
  assert.equal(fileDApprobation(avecUne).length, 1, "une demande -> file de 1");

  const plusieurs = { claudette: [{ approval_id: "a-1" }], cm: [{ approval_id: "a-2" }] };
  assert.equal(fileDApprobation(plusieurs).length, 2, "deux agents, deux demandes -> file de 2 (a plat)");
});
