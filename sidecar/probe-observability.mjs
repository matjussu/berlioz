// SONDE : que expose REELLEMENT le SDK sur l'etat interne d'une session ?
// On ne construit rien avant d'avoir vu. Cette sonde imprime la structure
// brute des messages qui pourraient porter contexte, usage, outils,
// sous-agents - et surtout ce qui est ABSENT.
// Usage : node probe-observability.mjs

import { query } from "@anthropic-ai/claude-agent-sdk";

const seen = {
  types: new Set(),
  usageShapes: new Set(),
  toolUses: [],
  initFields: null,
  resultFields: null,
  contextFields: new Set(),
};

const env = { ...process.env };
delete env.ANTHROPIC_API_KEY;

const stream = query({
  prompt:
    "Utilise l'outil Glob pour lister les fichiers *.md du dossier courant, puis reponds en une phrase.",
  options: {
    cwd: "/tmp",
    permissionMode: "default",
    settingSources: [],
    allowedTools: ["Glob", "Read"],
    includePartialMessages: true,
    env,
  },
});

for await (const m of stream) {
  seen.types.add(m.type + (m.subtype ? `/${m.subtype}` : ""));

  if (m.type === "system" && m.subtype === "init") {
    seen.initFields = Object.keys(m).sort();
    // tout champ evoquant une limite ou une fenetre nous interesse
    for (const k of Object.keys(m)) {
      if (/context|window|limit|max|token/i.test(k)) seen.contextFields.add(`init.${k}`);
    }
    console.log("[init] champs:", seen.initFields.join(", "));
    if (m.tools) console.log("[init] tools disponibles:", m.tools.length, m.tools.slice(0, 8).join(", "), "...");
    if (m.mcp_servers) console.log("[init] mcp_servers:", JSON.stringify(m.mcp_servers));
    if (m.slash_commands) console.log("[init] slash_commands:", (m.slash_commands || []).length);
    if (m.model) console.log("[init] model:", m.model);
  }

  if (m.type === "assistant" && m.message?.usage) {
    seen.usageShapes.add(Object.keys(m.message.usage).sort().join("|"));
  }

  if (m.type === "assistant") {
    for (const c of m.message?.content ?? []) {
      if (c.type === "tool_use") {
        seen.toolUses.push({ name: c.name, id: c.id, caller: c.caller?.type ?? null });
      }
    }
  }

  if (m.type === "result") {
    seen.resultFields = Object.keys(m).sort();
    console.log("[result] champs:", seen.resultFields.join(", "));
    if (m.usage) console.log("[result] usage:", JSON.stringify(m.usage));
    if (m.total_cost_usd !== undefined) console.log("[result] total_cost_usd:", m.total_cost_usd);
    if (m.modelUsage) console.log("[result] modelUsage:", JSON.stringify(m.modelUsage).slice(0, 400));
    for (const k of Object.keys(m)) {
      if (/context|window|limit|max/i.test(k)) seen.contextFields.add(`result.${k}`);
    }
  }
}

console.log("\n===== SYNTHESE =====");
console.log("types de messages vus :", [...seen.types].join(", "));
console.log("formes d'usage :", [...seen.usageShapes].join("  ||  "));
console.log("tool_use captures :", JSON.stringify(seen.toolUses));
console.log(
  "champs evoquant une limite de contexte :",
  seen.contextFields.size ? [...seen.contextFields].join(", ") : "AUCUN"
);
