// Unitaires de texteDuTour (a sec) : deltas prioritaires, repli sur le message
// assistant COMPLET quand 0 delta (built-in synthetiques /context, /model),
// anti double-comptage sur un vrai tour.
//
// FALSIFICATION (regle 9). Le controle POSITIF (assistant-only rend un texte
// NON VIDE) tourne DANS LE MEME RUN que les autres. Sous
// ROSTER_SABOTAGE=built-in-assistant-ignore, le repli est coupe -> l'assistant
// complet est ignore, la sortie des built-in devient VIDE, l'assertion rougit.
// (Voir la CASE CAPTURE-TOUR-BUILTIN de test-falsification.mjs.)

import { test } from "node:test";
import assert from "node:assert/strict";
import { texteDuTour } from "./src/capture-tour.mjs";

const sabote = (process.env.ROSTER_SABOTAGE ?? "")
  .split(",")
  .map((s) => s.trim())
  .includes("built-in-assistant-ignore");

const delta = (text) => ({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text } } });
const assistant = (text) => ({ type: "assistant", message: { content: [{ type: "text", text }] } });
const result = () => ({ type: "result", subtype: "success" });

test("deltas seuls -> texte des deltas", () => {
  assert.equal(texteDuTour([delta("Bon"), delta("jour"), result()], { sabote }), "Bonjour");
});

test("GARANTIE : assistant COMPLET seul (built-in, 0 delta) -> texte NON VIDE", () => {
  // On asserte la GARANTIE (la sortie revient), quel que soit le levier. Sous
  // built-in-assistant-ignore, texteDuTour rend "" -> l'assertion rougit.
  const r = texteDuTour([assistant("## Context Usage\n25k/200k"), result()], { sabote });
  assert.equal(
    r,
    "## Context Usage\n25k/200k",
    sabote ? "FALSIF attendue : sous le levier, l'assistant complet est ignore -> vide" : undefined,
  );
});

test("ANTI DOUBLE-COMPTAGE : un vrai tour (deltas PUIS assistant final identique) ne compte pas 2x", () => {
  // Vrai des deux cotes : le levier ne touche que le repli, pas les deltas.
  const r = texteDuTour([delta("AB"), assistant("AB"), result()], { sabote });
  assert.equal(r, "AB");
});

test("assistant complet a plusieurs blocs texte -> concatenes", () => {
  const p = [{ type: "assistant", message: { content: [{ type: "text", text: "A" }, { type: "tool_use", name: "x", id: "1" }, { type: "text", text: "B" }] } }, result()];
  const r = texteDuTour(p, { sabote });
  // GARANTIE (rougit sous le levier) : les blocs texte sont bien lus.
  assert.equal(r, "AB", sabote ? "FALSIF attendue : sous le levier, vide" : undefined);
});

test("aucune sortie -> chaine vide", () => {
  assert.equal(texteDuTour([result()], { sabote }), "");
  assert.equal(texteDuTour([], { sabote }), "");
});
