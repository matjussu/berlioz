// Unitaires de materialiserTexteAssistant (rendu du texte assistant COMPLET dans
// le fil quand le tour n'a produit aucun delta - built-in /context, /model).
//
// FALSIFICATION (regle 9). Les GARANTIES sont assertees quel que soit le levier :
// sous ROSTER_SABOTAGE=assistant-complet-ignore, le texte complet est ignore ->
// materialiserTexteAssistant rend null, l'assertion "une bulle est creee" rougit.
// Les controles (anti-double-comptage, tool_use seul) rendent null des deux cotes.
// Script : test:chat-assistant:falsify.

import { test } from "node:test";
import assert from "node:assert/strict";
import { materialiserTexteAssistant } from "./chat-stream-assistant.mjs";

const sabote = (process.env.ROSTER_SABOTAGE ?? "")
  .split(",")
  .map((s) => s.trim())
  .includes("assistant-complet-ignore");

const assistantPayload = (text) => ({ message: { content: [{ type: "text", text }] } });

test("GARANTIE : un assistant COMPLET (built-in, 0 delta) cree une bulle avec son texte", () => {
  const r = materialiserTexteAssistant([], assistantPayload("## Context Usage"), { sabote });
  assert.notEqual(r, null, sabote ? "FALSIF attendue : sous le levier, rien n'est materialise (bulle vide)" : undefined);
  assert.equal(r.length, 1);
  assert.equal(r[0].role, "assistant");
  assert.equal(r[0].text, "## Context Usage");
  assert.equal(r[0].done, false);
});

test("apres un tour CLOS, un assistant complet synthetique cree une NOUVELLE bulle", () => {
  const list = [{ role: "assistant", text: "reponse precedente", done: true }];
  const r = materialiserTexteAssistant(list, assistantPayload("Set model to Sonnet 5"), { sabote });
  assert.notEqual(r, null, sabote ? "FALSIF attendue : sous le levier, pas de bulle" : undefined);
  assert.equal(r.length, 2);
  assert.equal(r[1].text, "Set model to Sonnet 5");
});

test("CONTROLE anti double-comptage : une bulle assistant OUVERTE deja remplie par les deltas -> null (pas de doublon)", () => {
  const list = [{ role: "assistant", text: "deja par deltas", done: false }];
  assert.equal(materialiserTexteAssistant(list, assistantPayload("deja par deltas"), { sabote }), null);
});

test("CONTROLE : un message assistant SANS bloc texte (tool_use seul) -> null", () => {
  const p = { message: { content: [{ type: "tool_use", name: "Read", id: "t1" }] } };
  assert.equal(materialiserTexteAssistant([], p, { sabote }), null);
});
