// Sélecteur PUR du panneau de détail du contexte (Lot 4, détail-au-clic).
// Lit ce que Lot 3 a déjà mesuré (context.usage_detail = getContextUsage) et
// st.usage (tokens/coût/tours/durée). Testable en node, partagé front/vecteurs
// (même intention que chat-inbound.mjs et arbitrage.mjs).
//
// LA GARANTIE : le panneau n'affiche une répartition QUE si getContextUsage l'a
// mesurée ; usage_detail absent -> NonMesure (null), jamais une répartition
// fabriquée. Le levier contexte-detail-invente (injecté, miroir node de
// uiSabotage qui est localStorage-only) casse cette garantie -> le test rougit.

import { test } from "node:test";
import assert from "node:assert/strict";
import { repartitionContexte, resumeUsage } from "./contexte-detail.mjs";

const DETAIL = {
  categories: [
    { name: "Prompt systeme", tokens: 12000, color: "#888888" },
    { name: "Messages", tokens: 130000, color: "#44aa99" },
  ],
  mcpTools: [{ name: "send_message", serverName: "claude-peers", tokens: 500, isLoaded: true }],
  memoryFiles: [{ path: "CLAUDE.md", type: "project", tokens: 3000 }],
  totalTokens: 150000,
  maxTokens: 200000,
  percentage: 75,
};

const CTX_MESURE = { source: "mesure", total_tokens: 150000, window: 200000, percent: 75, usage_detail: DETAIL };
const CTX_VIDE = { source: "indisponible", total_tokens: null, window: null, percent: null, usage_detail: null };

test("répartition MESURÉE : categories/mcpTools/memoryFiles depuis usage_detail", () => {
  const r = repartitionContexte(CTX_MESURE);
  assert.equal(r.categories.length, 2);
  assert.equal(r.categories[0].name, "Prompt systeme");
  assert.equal(r.mcpTools.length, 1);
  assert.equal(r.mcpTools[0].serverName, "claude-peers");
  assert.equal(r.memoryFiles.length, 1);
  assert.equal(r.memoryFiles[0].path, "CLAUDE.md");
});

test("usage_detail absent -> null (NonMesure), jamais une répartition vide fabriquée", () => {
  assert.equal(repartitionContexte(CTX_VIDE), null);
  assert.equal(repartitionContexte(undefined), null);
});

test("source != mesure -> null même si un usage_detail traîne (pas de mesure -> pas d'affichage)", () => {
  const perime = { source: "indisponible", usage_detail: DETAIL };
  assert.equal(repartitionContexte(perime), null);
});

test("FALSIFICATION contexte-detail-invente : sous levier, usage_detail absent FABRIQUE une répartition", () => {
  const honnete = repartitionContexte(CTX_VIDE);
  const sabote = repartitionContexte(CTX_VIDE, { sabote: true });
  // Le levier CHANGE l'observation (protège de la preuve vide).
  assert.notDeepEqual(honnete, sabote, "le levier doit changer la sortie");
  // Honnête = null (NonMesure) ; saboté = une répartition inventée.
  assert.equal(honnete, null);
  assert.ok(sabote && sabote.categories.length > 0, "sous levier, une répartition est fabriquée sans mesure");
});

test("resumeUsage : après un tour, projette tokens/coût/tours/durée de st.usage", () => {
  const usage = {
    input_tokens: 4,
    output_tokens: 255,
    cache_read_input_tokens: 19643,
    cache_creation_input_tokens: 24584,
    cost_usd: 0.26,
    turns: 1,
    duration_ms: 8200,
  };
  const s = resumeUsage(usage);
  assert.equal(s.tokens_in, 4);
  assert.equal(s.tokens_out, 255);
  assert.equal(s.cache, 19643 + 24584);
  assert.equal(s.cout_usd, 0.26);
  assert.equal(s.tours, 1);
  assert.equal(s.duree_ms, 8200);
});

test("resumeUsage : aucun tour (turns 0) -> null, jamais des zéros affichés comme mesure", () => {
  assert.equal(resumeUsage({ turns: 0, input_tokens: 0 }), null);
  assert.equal(resumeUsage(undefined), null);
});
