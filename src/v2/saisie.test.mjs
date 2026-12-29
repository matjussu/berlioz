import test from "node:test";
import assert from "node:assert/strict";
import { effacer, saisiePorte } from "./saisie.ts";

test("la commande seule sur la ligne de saisie est validable", () => {
  assert.equal(saisiePorte(["● ok", "────", "❯\u00a0/model", "────", "  auto mode on"], "/model"), true);
});

test("un brouillon devant la commande ne l'est pas", () => {
  assert.equal(saisiePorte(["❯ efface tout/model"], "/model"), false);
});

test("une demande de permission ne l'est pas, même avec un ancien /model plus haut", () => {
  assert.equal(saisiePorte(["❯ /model", "Do you want to proceed?", "❯ 1. Yes", "  2. No"], "/model"), false);
});

test("un écran sans ligne de saisie ne l'est pas", () => {
  assert.equal(saisiePorte([], "/model"), false);
  assert.equal(saisiePorte(["/model"], "/model"), false);
});

test("effacer rend une touche retour par caractère", () => {
  assert.equal(effacer("/model"), "\x7f".repeat(6));
});
