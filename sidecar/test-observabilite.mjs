// Observabilite des agents : vecteurs O1-O7.
//
// SUITE A SEC : aucune session SDK n'est lancee. Les messages du SDK sont
// REJOUES a partir de formes REELLES capturees par probe-observability.mjs
// le 20/07 - pas de formes inventees, sinon on testerait un SDK imaginaire.
// Un vecteur separe (test-observabilite-live.mjs) verifie sur session reelle.
// Usage : node test-observabilite.mjs

import assert from "node:assert/strict";
import { emptyState, applyMessage, appliquerContexteUsage, publicView } from "./src/observability/state.mjs";

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
  return ok;
};

// ---- formes REELLES observees par la sonde (20/07, SDK 0.3.215) ----
const INIT = {
  type: "system",
  subtype: "init",
  session_id: "sess-1",
  model: "claude-opus-4-8[1m]",
  tools: ["Task", "Bash", "Glob", "Read", "Edit", "WebFetch"],
  slash_commands: new Array(43).fill("x"),
  skills: ["verify-web", "commit"],
  mcp_servers: [
    { name: "claude.ai Notion", status: "pending" },
    { name: "claude.ai Canva", status: "needs-auth" },
  ],
};
const toolUse = (name, id, input = {}, caller = "direct") => ({
  type: "assistant",
  message: { content: [{ type: "tool_use", name, id, input, caller: { type: caller } }] },
});
const toolResult = (id) => ({
  type: "user",
  message: { content: [{ type: "tool_result", tool_use_id: id }] },
});
const RESULT = {
  type: "result",
  subtype: "success",
  num_turns: 1,
  total_cost_usd: 0.2626995,
  duration_ms: 8200,
  usage: {
    input_tokens: 4,
    output_tokens: 255,
    cache_read_input_tokens: 19643,
    cache_creation_input_tokens: 24584,
  },
  modelUsage: {
    "claude-opus-4-8[1m]": { contextWindow: 1000000, maxOutputTokens: 64000 },
  },
};

// Forme REELLE de getContextUsage() (SDK 0.3.215, interface Query, sdk.d.ts:2403
// -> SDKControlGetContextUsageResponse 3028). C'est la MESURE du contexte
// fenetre : totalTokens est le CUMUL reel (prompt systeme, outils, historique,
// memoire), maxTokens la fenetre, percentage le calcul cote CLI. Pull, pas
// message stream : le moteur l'appelle en fin de tour (agent-child mesurerContexte).
const CTXUSAGE = {
  categories: [
    { name: "Prompt systeme", tokens: 12000, color: "#888888" },
    { name: "Messages", tokens: 130000, color: "#44aa99" },
  ],
  totalTokens: 150000,
  maxTokens: 200000,
  rawMaxTokens: 200000,
  percentage: 75,
  gridRows: [],
  model: "claude-opus-4-8",
  memoryFiles: [{ path: "CLAUDE.md", type: "project", tokens: 3000 }],
  mcpTools: [{ name: "send_message", serverName: "claude-peers", tokens: 500, isLoaded: true }],
};

// ---------- O1 disponible vs utilise ----------
{
  const st = emptyState("dev");
  applyMessage(st, INIT);
  let v = publicView(st);
  check(v.tooling.tools_available === 6, "O1: outils DISPONIBLES mesures depuis init");
  check(v.tooling.tools_used.length === 0, "O1: aucun outil marque utilise avant appel");
  check(v.tooling.mcp_called.length === 0, "O1: aucun MCP marque appele avant appel");

  applyMessage(st, toolUse("Glob", "t1"));
  v = publicView(st);
  const used = v.tooling.tools_used.map((t) => t.name);
  check(used.includes("Glob"), "O1: Glob apparait comme UTILISE apres appel");
  check(!used.includes("Read"), "O1: un outil disponible mais jamais appele n'est PAS utilise");
  check(
    v.tooling.tools_available === 6 && used.length === 1,
    "O1: la distinction disponible/utilise est nette"
  );
}

// ---------- O8 les NOMS disponibles, et leur provenance ----------
{
  // L'interface doit pouvoir opposer nommement "utilise" et "disponible".
  // Les noms etaient deja mesures : on verifie qu'ils sortent, et surtout
  // qu'ils restent une MESURE DE SESSION et non une configuration.
  const st = emptyState("dev");
  let v = publicView(st);
  check(
    v.tooling.tools_available_names.length === 0 && v.tooling.measured_at === null,
    "O8: avant toute session, aucun outil disponible connu (et rien d'invente)"
  );

  applyMessage(st, INIT);
  v = publicView(st);
  check(
    v.tooling.tools_available_names.includes("Read") &&
      v.tooling.tools_available_names.length === v.tooling.tools_available,
    "O8: les noms disponibles sont exposes et coherents avec le compte"
  );
  check(
    typeof v.tooling.measured_at === "string",
    "O8: la mesure est datee (l'UI peut dire QUAND elle a ete faite)"
  );

  applyMessage(st, toolUse("Glob", "t8"));
  v = publicView(st);
  const utilises = v.tooling.tools_used.map((t) => t.name);
  check(
    v.tooling.tools_available_names.includes("Glob") && utilises.includes("Glob"),
    "O8: un outil utilise reste aussi disponible"
  );
  check(
    v.tooling.tools_available_names.includes("Read") && !utilises.includes("Read"),
    "O8: un outil disponible jamais appele n'apparait pas comme utilise"
  );
}

// ---------- O9 noms des commandes disponibles ----------
{
  // Une palette de commandes doit lister ce que la SESSION expose reellement,
  // jamais une liste ecrite en dur : sinon elle proposerait des commandes
  // inexistantes, et l'utilisateur croirait a un bug de la commande.
  const st = emptyState("dev");
  let v = publicView(st);
  check(v.tooling.slash_commands_names.length === 0, "O9: aucune commande connue avant session");

  applyMessage(st, { ...INIT, slash_commands: ["clear", { name: "cost", description: "consommation" }] });
  v = publicView(st);
  const noms = v.tooling.slash_commands_names.map((c) => c.name);
  check(noms.includes("clear") && noms.includes("cost"), "O9: les deux formes (chaine et objet) sont acceptees");
  const cost = v.tooling.slash_commands_names.find((c) => c.name === "cost");
  const clear = v.tooling.slash_commands_names.find((c) => c.name === "clear");
  check(cost.description === "consommation", "O9: une description fournie est conservee");
  check(clear.description === null, "O9: une description ABSENTE reste nulle (rien n'est invente)");
}

// ---------- O2 occupe vs en attente ----------
{
  const st = emptyState("dev");
  applyMessage(st, INIT);
  check(publicView(st).busy === false, "O2: agent au repos apres init");
  applyMessage(st, toolUse("Bash", "b1", { command: "npm test" }));
  const busy = publicView(st);
  check(busy.busy === true, "O2: agent OCCUPE pendant un outil");
  check(busy.current_tool?.name === "Bash", "O2: l'outil en cours est nomme");
  // Entre deux outils, l'agent TRAVAILLE toujours (le modele genere la
  // suite). L'afficher "en attente" a ce moment serait exactement le bug
  // que la garantie interdit. Ce qui se vide, c'est l'outil courant.
  applyMessage(st, toolResult("b1"));
  const between = publicView(st);
  check(between.current_tool === null, "O2: aucun outil en cours apres le resultat");
  check(
    between.busy === true,
    "O2: l'agent reste OCCUPE entre deux outils (tour non termine)"
  );
  applyMessage(st, toolUse("Glob", "g1"));
  applyMessage(st, RESULT);
  const done = publicView(st);
  check(done.busy === false, "O2: en attente SEULEMENT a la fin du tour");
  check(done.current_tool === null, "O2: outil courant vide en fin de tour");
}

// ---------- O3 shells et sous-agents visibles ----------
{
  const st = emptyState("dev");
  applyMessage(st, INIT);
  applyMessage(st, toolUse("Bash", "b1", { command: "pnpm build && pnpm test" }));
  applyMessage(st, toolUse("Task", "t1", { subagent_type: "code-reviewer" }));
  const v = publicView(st);
  check(v.shells.running.length === 1, "O3: shell en cours visible");
  check(
    v.shells.running[0].command === "pnpm build && pnpm test",
    "O3: la COMMANDE est visible, pas juste 'un shell tourne'"
  );
  check(v.subagents.running.length === 1, "O3: sous-agent en cours visible");
  check(v.subagents.running[0].name === "code-reviewer", "O3: type du sous-agent");
  applyMessage(st, toolResult("b1"));
  const v2 = publicView(st);
  check(v2.shells.running.length === 0 && v2.shells.finished === 1, "O3: shell termine");
  check(v2.subagents.running.length === 1, "O3: le sous-agent tourne toujours");
}

// ---------- O4 MCP appele vs seulement connecte ----------
{
  const st = emptyState("dev");
  applyMessage(st, INIT);
  check(publicView(st).tooling.mcp_servers.length === 2, "O4: serveurs MCP listes avec statut");
  check(
    publicView(st).tooling.mcp_servers.every((m) => m.called === false),
    "O4: aucun marque appele au depart"
  );
  applyMessage(st, toolUse("mcp__Notion__notion-search", "m1"));
  const v = publicView(st);
  check(v.tooling.mcp_called.length === 1, "O4: le MCP reellement appele est identifie");
  check(/Notion/.test(v.tooling.mcp_called[0]), "O4: bon serveur attribue");
  check(
    v.tooling.mcp_servers.find((m) => /Canva/.test(m.name)).called === false,
    "O4: un MCP connecte mais jamais appele reste non-appele"
  );
}

// ---------- O5 conso : cout et tokens MESURES (total_cost_usd du result) ----------
{
  const st = emptyState("dev");
  applyMessage(st, INIT);
  applyMessage(st, RESULT);
  const v = publicView(st);
  check(v.usage.cost_usd > 0 && v.usage.source === "mesure", "O5: cout MESURE (total_cost_usd)");
  check(v.usage.output_tokens === 255, "O5: tokens mesures, pas estimes");
  // Lot 4 : la duree cumulee vient du result SDK (duration_ms), meme site que
  // turns/cost. Alimente le resume du panneau detail-au-clic.
  check(v.usage.duration_ms === 8200, "O5: duree cumulee mesuree (result.duration_ms)");
}

// ---------- O5b contexte : SOURCE UNIQUE getContextUsage, jamais derive ----------
//
// Lot 3 (25/08). La jauge lisait l'occupation approchee du DERNIER TOUR
// (input+cache), derivee dans applyMessage. Elle lit desormais le CUMUL reel
// rendu par getContextUsage() (mesure SDK, methode pull) : la derivation
// dernier-tour est retiree, il n'y a plus qu'une source.
{
  const st = emptyState("dev");
  applyMessage(st, INIT);
  applyMessage(st, RESULT); // un tour a eu lieu : le result ne touche PLUS le contexte
  const before = publicView(st);
  check(before.context.source === "indisponible", "O5b: le result ne fabrique aucun contexte (plus de derivation dernier-tour)");
  check(before.context.percent === null, "O5b: PAS de pourcentage avant mesure getContextUsage");

  appliquerContexteUsage(st, CTXUSAGE);
  const v = publicView(st);
  check(v.context.total_tokens === 150000, "O5b: total = getContextUsage().totalTokens (cumul reel, pas l'occupation d'un tour)");
  check(v.context.window === 200000, "O5b: window = getContextUsage().maxTokens (mesure SDK)");
  check(v.context.percent === 75, "O5b: pourcentage = getContextUsage().percentage (calcul CLI, jamais re-derive)");
  check(v.context.source === "mesure", "O5b: occupation MESUREE (getContextUsage), pas derivee");
  check(
    v.context.usage_detail?.categories?.length === 2,
    "O5b: le payload getContextUsage ENTIER est surface (Lot 4 n'ajoute que l'UI)"
  );
}

// ---------- O6 contexte non mesurable : aucun pourcentage invente ----------
//
// getContextUsage n'a rien rendu d'exploitable (stream absent, methode retiree,
// reponse vide). La regle tient : une valeur NON MESUREE ne s'affiche pas comme
// mesuree. Le levier obs-fake-context fabrique un pourcentage a la place -> rouge.
{
  const st = emptyState("dev");
  applyMessage(st, INIT);
  appliquerContexteUsage(st, {}); // payload vide : rien a mesurer
  const v = publicView(st);
  check(v.context.percent === null, "O6: AUCUN pourcentage sur mesure absente");
  check(v.context.source === "indisponible", "O6: provenance 'indisponible'");
  check(Boolean(v.context.note), "O6: la raison est dite, pas juste un champ vide");
}

// ---------- O7 sante : boucle anormale ----------
{
  const st = emptyState("dev");
  applyMessage(st, INIT);
  for (let i = 0; i < 4; i++) {
    applyMessage(st, toolUse("Bash", `b${i}`, { command: "echo x" }));
    applyMessage(st, toolResult(`b${i}`));
  }
  check(publicView(st).health.repeated_tool === null, "O7: 4 appels identiques = pas encore d'alerte");
  applyMessage(st, toolUse("Bash", "b4", { command: "echo x" }));
  const v = publicView(st);
  check(v.health.repeated_tool?.tool === "Bash", "O7: boucle detectee au seuil");
  check(v.health.issues.includes("boucle-outil"), "O7: signalee dans les problemes");
  // pas de faux positif quand les outils alternent
  const st2 = emptyState("x");
  applyMessage(st2, INIT);
  // identifiants deterministes : aucun alea dans une suite de preuve, meme
  // quand il semble inoffensif. Un test doit pouvoir etre rejoue a
  // l'identique par un auditeur.
  ["Bash", "Glob", "Bash", "Read", "Bash"].forEach((n, i) => {
    applyMessage(st2, toolUse(n, `alt-${i}`));
  });
  check(publicView(st2).health.repeated_tool === null, "O7: pas de faux positif si les outils alternent");
}

console.log(
  failures === 0
    ? "\nOBSERVABILITE AGENTS : O1-O7 = PASS (a sec, aucune session SDK)"
    : `\nOBSERVABILITE AGENTS : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
