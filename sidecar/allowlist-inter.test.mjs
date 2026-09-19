// Unitaires du parseur STRICT de l'allowlist inter-agents (commandeInterAgent).
// La falsification du defaut-deny sur le VRAI chemin (une commande hors-liste est
// dispatchee sous le levier) est portee par test-commande-inter.mjs ; ici on juge
// les regles de PARSING a sec.

import { test } from "node:test";
import assert from "node:assert/strict";
import { commandeInterAgent, estAutoriseeInterAgent } from "./src/telegram/commandes-allowlist.mjs";

const sabote = (process.env.ROSTER_SABOTAGE ?? "")
  .split(",")
  .map((s) => s.trim())
  .includes("allowlist-inter-ouverte");

test("allowlist inter-agents contient clear, model, context (surface separee de Telegram)", () => {
  assert.ok(estAutoriseeInterAgent("clear"));
  assert.ok(estAutoriseeInterAgent("model"));
  assert.ok(estAutoriseeInterAgent("context"));
});

test("commande bare autorisee -> { nom, texte } (insensible a la casse, @bot ignore)", () => {
  assert.deepEqual(commandeInterAgent("/clear"), { nom: "clear", texte: "/clear" });
  assert.deepEqual(commandeInterAgent("/context"), { nom: "context", texte: "/context" });
  assert.deepEqual(commandeInterAgent("/CLEAR"), { nom: "clear", texte: "/clear" });
  assert.deepEqual(commandeInterAgent("/context@berliozbot"), { nom: "context", texte: "/context" });
});

test("/model exige un argument : avec -> {nom,texte} ; sans -> null", () => {
  assert.deepEqual(commandeInterAgent("/model sonnet"), { nom: "model", texte: "/model sonnet" });
  assert.equal(commandeInterAgent("/model"), null);
});

test("STRICT : une commande SANS arg suivie de texte n'est pas une commande bare -> null", () => {
  assert.equal(commandeInterAgent("/clear fais aussi le menage"), null);
});

test("ce qui n'est pas une commande (pas de /) -> null", () => {
  assert.equal(commandeInterAgent("bonjour pair"), null);
  assert.equal(commandeInterAgent(""), null);
  assert.equal(commandeInterAgent(undefined), null);
});

test("DEFAUT-DENY : une commande HORS allowlist -> null (laissee en [BUS])", () => {
  // Lever-aware : sous allowlist-inter-ouverte, elle serait acceptee (le defaut-deny
  // tombe). La preuve de falsif du defaut-deny est portee cote chemin reel par
  // test-commande-inter.mjs ; ici on ne rougit pas a tort si le levier est actif.
  if (sabote) {
    assert.notEqual(commandeInterAgent("/deploy"), null);
  } else {
    assert.equal(commandeInterAgent("/deploy"), null);
  }
});
