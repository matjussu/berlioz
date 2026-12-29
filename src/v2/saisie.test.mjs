import test from "node:test";
import assert from "node:assert/strict";
import { effacer, saisiePorte } from "./saisie.ts";

const FILET = "─".repeat(40);
// Relevé sur Claude Code 2.1.358 le 29/12/2026.
const avecMenu = (choisie) => [
  "✻ Cogitated for 0s · done 1:21", "",
  FILET + " travail-1 ─",
  "❯\u00a0/model",
  FILET,
  `  ❯ ${choisie}   Switch model (currently Haiku 5.5)`,
  "    /effort                     Set the model's effort level", "",
];

test("le menu des commandes ouvert dessous ne gêne pas", () => {
  assert.equal(saisiePorte(avecMenu("/model"), "/model"), true);
});

test("si le menu a choisi une autre commande, on ne valide pas", () => {
  assert.equal(saisiePorte(avecMenu("/modele-maison"), "/model"), false);
});

test("un brouillon de plusieurs lignes ne passe pas", () => {
  assert.equal(saisiePorte([FILET, "❯ efface tout", "  /model", FILET], "/model"), false);
});

test("la commande seule sur la ligne de saisie est validable", () => {
  assert.equal(saisiePorte(["● ok", FILET, "❯\u00a0/model", FILET, "  auto mode on"], "/model"), true);
});

test("un brouillon devant la commande ne l'est pas", () => {
  assert.equal(saisiePorte([FILET, "❯ efface tout/model", FILET], "/model"), false);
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
