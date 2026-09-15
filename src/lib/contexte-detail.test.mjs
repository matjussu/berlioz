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
import { CATEGORIES_CONNUES, SEUIL_AUTRES, repartitionContexte, resumeUsage, textureCategorie, vueContexte } from "./contexte-detail.mjs";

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

// ---------------------------------------------------------------------------
// LA VUE FACON /context (ordre 2026-09-15-2053, sous-lot C). Decor a la FORME REELLE,
// relevee dans la source de getContextUsage du binaire claude du SDK 0.3.215 (16/09) :
// ordre du SDK, cles de theme, differees `isDeferred`, agents, Skills, tampon. C'est
// aussi le decor de la doublure (sidecar/test/berlioz-child.mjs, BERLIOZ_CHILD_MESURES).
// ---------------------------------------------------------------------------
const REEL = {
  totalTokens: 124000,
  maxTokens: 200000,
  rawMaxTokens: 200000,
  percentage: 62,
  model: "claude-opus-4-1-20250805",
  categories: [
    { name: "System prompt", tokens: 3000, color: "promptBorder" },
    { name: "System tools", tokens: 28000, color: "inactive" },
    { name: "MCP tools", tokens: 4000, color: "cyan_FOR_SUBAGENTS_ONLY" },
    { name: "MCP tools (deferred)", tokens: 9000, color: "inactive", isDeferred: true },
    { name: "System tools (deferred)", tokens: 17600, color: "inactive", isDeferred: true },
    { name: "Custom agents", tokens: 1000, color: "permission" },
    { name: "Memory files", tokens: 18000, color: "claude" },
    { name: "Skills", tokens: 8000, color: "warning" },
    { name: "Messages", tokens: 62000, color: "purple_FOR_SUBAGENTS_ONLY" },
    { name: "Autocompact buffer", tokens: 33000, color: "inactive" },
    { name: "Free space", tokens: 43000, color: "promptBorder" },
  ],
  mcpTools: [
    { name: "send_message", serverName: "claude-peers", tokens: 1500, isLoaded: true },
    { name: "list_peers", serverName: "claude-peers", tokens: 2500, isLoaded: true },
    { name: "query-docs", serverName: "context7", tokens: 3000, isLoaded: false },
    { name: "resolve-library-id", serverName: "context7", tokens: 3000, isLoaded: false },
    { name: "read_pdf", serverName: "pdf-reader", tokens: 3000, isLoaded: false },
  ],
  agents: [
    { agentType: "code-reviewer-dev", source: "projectSettings", tokens: 600 },
    { agentType: "test-writer", source: "projectSettings", tokens: 400 },
  ],
  memoryFiles: [{ path: "CLAUDE.md", type: "project", tokens: 18000 }],
};
const ctx = (detail) => ({ source: "mesure", total_tokens: 124000, window: 200000, percent: 62, usage_detail: detail });
const avec = (categories) => ctx({ ...REEL, categories });
const noms = (liste) => liste.map((x) => x.nom);

test("VUE, decor : la forme reelle tient ses sommes (occupe hors differees = total ; occupe + tampon + libre = fenetre)", () => {
  const comptees = REEL.categories.filter((c) => !c.isDeferred);
  const occupe = comptees.filter((c) => !["Autocompact buffer", "Free space"].includes(c.name)).reduce((t, c) => t + c.tokens, 0);
  assert.equal(occupe, REEL.totalTokens);
  assert.equal(comptees.reduce((t, c) => t + c.tokens, 0), REEL.maxTokens);
  for (const c of REEL.categories) assert.ok(CATEGORIES_CONNUES.includes(c.name), `${c.name} est une categorie du SDK`);
});

test("VUE, LISTE : occupees par taille, puis tampon et libre, puis les differees sans pourcentage ; textures fixes", () => {
  const v = vueContexte(ctx(REEL));
  assert.deepEqual(noms(v.lignes), [
    "Messages", "System tools", "Memory files", "Skills", "MCP tools", "System prompt", "Custom agents",
    "Autocompact buffer", "Free space", "MCP tools (deferred)", "System tools (deferred)",
  ]);
  assert.deepEqual(v.lignes.map((l) => l.texture), ["encre", "hachure", "hachure-orange", "cadre", "orange", "cadre", "cadre", "tiret", "libre", "cadre", "cadre"]);
  assert.deepEqual(v.lignes.slice(0, 3).map((l) => l.pct), [31, 14, 9]);
  assert.deepEqual(v.lignes.slice(-2).map((l) => [l.pct, l.differee]), [[null, true], [null, true]], "une differee n'a pas de part de la fenetre");
  assert.deepEqual([v.total, v.fenetre, v.percent], [124000, 200000, 62]);
});

test("VUE, BARRE : textures propres au-dessus du seuil, le reste occupe dans Autres, tampon et libre ; somme = fenetre, aucune differee", () => {
  const v = vueContexte(ctx(REEL));
  assert.deepEqual(noms(v.segments), ["Messages", "System tools", "Memory files", "MCP tools", "Autres", "Autocompact buffer", "Free space"]);
  const autres = v.segments.find((s) => s.nom === "Autres");
  assert.deepEqual([autres.tokens, autres.texture, autres.membres], [12000, "cadre", ["Skills", "System prompt", "Custom agents"]]);
  assert.equal(v.segments.reduce((t, s) => t + s.tokens, 0), 200000, "la barre remplit exactement la fenetre");
  assert.ok(!v.segments.some((s) => /deferred/.test(s.nom) || s.membres?.some((m) => /deferred/.test(m))), "aucune differee dans la barre");
  assert.equal(v.segments[0].part, 0.31);
});

test("VUE, SEUIL : a 1 % une texture propre garde son segment, juste en dessous elle rejoint Autres", () => {
  assert.equal(SEUIL_AUTRES, 0.01);
  const regle = (mcp) =>
    REEL.categories.map((c) => (c.name === "MCP tools" ? { ...c, tokens: mcp } : c.name === "Free space" ? { ...c, tokens: 43000 + (4000 - mcp) } : c));
  assert.ok(noms(vueContexte(avec(regle(2000))).segments).includes("MCP tools"), "2 000 / 200 000 = 1 % : segment propre");
  const sous = vueContexte(avec(regle(1999)));
  assert.ok(!noms(sous.segments).includes("MCP tools") && sous.segments.find((s) => s.nom === "Autres").membres.includes("MCP tools"), "1 999 : dans Autres");
  assert.equal(sous.lignes.find((l) => l.nom === "MCP tools").texture, "orange", "la ligne garde sa texture fixe");
});

test("VUE, INCONNUE : une categorie hors du SDK s'ecrit sous son nom brut, en cadre, et compte dans Autres", () => {
  const cats = [...REEL.categories.slice(0, -1), { name: "Nouvelle chose", tokens: 2000, color: "inactive" }, { name: "Free space", tokens: 41000, color: "promptBorder" }];
  const v = vueContexte(avec(cats));
  const l = v.lignes.find((x) => x.nom === "Nouvelle chose");
  assert.deepEqual([l?.texture, l?.pct], ["cadre", 1]);
  assert.ok(v.segments.find((s) => s.nom === "Autres").membres.includes("Nouvelle chose"));
  assert.equal(textureCategorie("Nouvelle chose"), "cadre");
});

test("VUE, DEPLIABLES : outils MCP (tous, charges et differes), agents, fichiers memoire ; absent ou vide -> pas de section", () => {
  const v = vueContexte(ctx(REEL));
  assert.deepEqual([v.outilsMcp.nombre, v.outilsMcp.tokens], [5, 13000]);
  assert.deepEqual([v.agents.nombre, v.agents.tokens], [2, 1000]);
  assert.deepEqual([v.memoire.nombre, v.memoire.tokens], [1, 18000]);
  const sans = vueContexte(ctx({ ...REEL, agents: undefined, mcpTools: [] }));
  assert.deepEqual([sans.agents, sans.outilsMcp], [null, null], "jamais une section a zero");
});

test("VUE, NON MESURE : pas de repartition -> null ; sous contexte-detail-invente, une ligne est fabriquee", () => {
  const vide = { source: "indisponible", total_tokens: null, window: null, percent: null, usage_detail: null };
  assert.equal(vueContexte(vide), null);
  assert.equal(vueContexte(undefined), null);
  const inventee = vueContexte(vide, { inventee: true });
  assert.ok(inventee && inventee.lignes.length > 0 && inventee.segments.length === 0, "le levier existant reste observable dans la vue");
});

test("FALSIFICATION contexte-differes-comptes : sous levier, les differees entrent dans la barre et elle deborde la fenetre", () => {
  const honnete = vueContexte(ctx(REEL));
  const sabote = vueContexte(ctx(REEL), { differesComptes: true });
  assert.equal(honnete.segments.reduce((t, s) => t + s.tokens, 0), 200000);
  assert.equal(sabote.segments.reduce((t, s) => t + s.tokens, 0), 200000 + 9000 + 17600, "le test BARRE rougit : la somme deborde");
  assert.ok(sabote.segments.find((s) => s.nom === "Autres").membres.includes("MCP tools (deferred)"));
});

test("FALSIFICATION contexte-categorie-inconnue-avalee : sous levier, la ligne inconnue disparait", () => {
  const cats = [...REEL.categories.slice(0, -1), { name: "Nouvelle chose", tokens: 2000, color: "inactive" }, { name: "Free space", tokens: 41000, color: "promptBorder" }];
  assert.ok(noms(vueContexte(avec(cats)).lignes).includes("Nouvelle chose"));
  assert.ok(!noms(vueContexte(avec(cats), { inconnueAvalee: true }).lignes).includes("Nouvelle chose"), "le test INCONNUE rougit");
});
