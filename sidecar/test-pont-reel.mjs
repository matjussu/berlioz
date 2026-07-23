// VECTEURS A SEC de la CAPTURE du reel de reconciliation (state.mjs -> publicView).
//
// test-reconciliation.mjs prouve que le COMPARATEUR tranche juste. Ici on prouve
// que la CAPTURE alimente le comparateur avec le bon reel : D1 = cles modelUsage
// (PAS l'echo system/init.model), D2 = effort_applique expose, D5 = plugins.
// On rejoue les formes REELLES du SDK 0.3.215 (cf probe-observability, types SDK).
//
// Le coeur anti-tautologie est le vecteur R2 : system/init.model dit "opus"
// (l'echo de la requete) alors que le TOUR a tourne sur haiku. La capture doit
// exposer haiku (le reel), pas opus (l'echo) - sinon D1 serait tautologique.
//
// Usage : node test-pont-reel.mjs

import { emptyState, applyMessage, publicView } from "./src/observability/state.mjs";

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
  return ok;
};

const INIT = {
  type: "system",
  subtype: "init",
  session_id: "sess-1",
  model: "claude-opus-4-8[1m]",
  tools: ["Read", "Bash", "mcp__roster-bus__bus_publish"],
  slash_commands: [],
  skills: ["verify-web", "commit"],
  plugins: [
    { name: "superpowers", path: "/x", version: "1.0" },
    { name: "context7", path: "/y" },
  ],
  mcp_servers: [{ name: "roster-bus", status: "connected" }],
};

// ---- R1 : avant tout tour, D1 est NON MESURE (model_usage null), les plugins
// sont deja captures (system/init ne requiert pas de tour pour eux).
{
  const st = emptyState("dev");
  applyMessage(st, INIT);
  const v = publicView(st);
  check(v.model_usage === null, "R1: aucun tour joue -> model_usage null (D1 NON MESURE)");
  check(v.effort_applied === null, "R1: aucun tool-call -> effort_applied null (D2 NON MESURE)");
  check(JSON.stringify(v.tooling.plugins_names) === JSON.stringify(["superpowers", "context7"]), "R1: plugins captures a system/init (D5)");
  check(v.model === "claude-opus-4-8[1m]", "R1: l'echo system/init.model reste expose (pour l'affichage), distinct du reel");
}

// ---- R2 : LE COEUR ANTI-TAUTOLOGIE. L'echo dit opus, le TOUR a tourne haiku.
// La capture doit exposer les cles modelUsage (haiku), pas l'echo (opus).
{
  const st = emptyState("dev");
  applyMessage(st, INIT); // st.model = echo "claude-opus-4-8[1m]"
  const RESULT = {
    type: "result",
    subtype: "success",
    num_turns: 1,
    usage: { input_tokens: 4, output_tokens: 255, cache_read_input_tokens: 100, cache_creation_input_tokens: 100 },
    modelUsage: {
      "claude-haiku-4-5-20251001": { outputTokens: 255, contextWindow: 200000, maxOutputTokens: 8000 },
    },
  };
  applyMessage(st, RESULT);
  const v = publicView(st);
  check(v.model === "claude-opus-4-8[1m]", "R2: l'ECHO reste opus (system/init.model)");
  check(v.model_usage !== null && v.model_usage.keys.length === 1, "R2: model_usage capture depuis modelUsage");
  check(v.model_usage.keys[0] === "claude-haiku-4-5-20251001", "R2: le REEL expose est HAIKU (la cle modelUsage), PAS l'echo opus -> D1 non tautologique");
  check(v.model_usage.primary === "claude-haiku-4-5-20251001", "R2: primaire = la cle qui porte le tour");
  check(v.model_usage.subtype === "success", "R2: subtype capture (repere un tour en erreur)");
}

// ---- R3 : primaire = cle qui porte le gros des tokens de SORTIE (fast-model
// secondaire discrimine du modele principal).
{
  const st = emptyState("dev");
  applyMessage(st, INIT);
  applyMessage(st, {
    type: "result",
    subtype: "success",
    usage: { output_tokens: 300 },
    modelUsage: {
      "claude-opus-4-8[1m]": { outputTokens: 300, contextWindow: 1000000 },
      "claude-haiku-4-5-20251001": { outputTokens: 12, contextWindow: 200000 },
    },
  });
  const v = publicView(st);
  check(v.model_usage.keys.length === 2, "R3: les DEUX cles sont capturees (multi-cles)");
  check(v.model_usage.primary === "claude-opus-4-8[1m]", "R3: primaire = plus d'outputTokens (opus), pas le fast-model secondaire");
}

// ---- R4 : effort_applied est expose tel que le superviseur le pose (le hook
// enfant en est la source ; ici on prouve juste que publicView le transmet, la
// pose reelle est exercee par test-pont-e2e sur session SDK).
{
  const st = emptyState("dev");
  applyMessage(st, INIT);
  st.effort_applied = { measured: true, level: "high", measured_at: "t" };
  check(publicView(st).effort_applied.level === "high", "R4: effort_applied traverse publicView");
  // absence d'effort (modele sans effort) : level null mais measured true.
  st.effort_applied = { measured: true, level: null, measured_at: "t" };
  const v = publicView(st);
  check(v.effort_applied.measured === true && v.effort_applied.level === null, "R4: 'measure mais sans niveau' (modele sans effort) traverse tel quel, distinct de NON MESURE");
}

console.log(echecs === 0 ? "\nPONT REEL (capture, a sec) : PASS" : `\nPONT REEL : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
