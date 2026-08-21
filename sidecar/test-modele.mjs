// Vecteur MODELE : le modele choisi dans les reglages arrive-t-il REELLEMENT
// jusqu'aux options de session du SDK ?
//
// Sans ce vecteur, on n'aurait fait que DEPLACER le controle mort d'un cran :
// agent.update ecrirait le champ, le superviseur le transmettrait, et
// personne ne saurait s'il atteint query(). Teste A SEC grace a l'extraction
// de buildSessionOptions en fonction pure.
//
// Usage : node test-modele.mjs
import assert from "node:assert/strict";
import { buildSessionOptions } from "./src/agent-child.mjs";

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

const base = {
  agentDir: "/tmp/x",
  mySlug: "nora",
  peerLine: "aucun",
  tools: ["Read"],
  busServer: {},
  preToolUseGate: () => {},
  buildEnv: () => ({}),
  onStderr: () => {},
};

// M1 : le modele demande atteint les options
{
  const o = buildSessionOptions({ ...base, model: "claude-sonnet-5" });
  check(o.model === "claude-sonnet-5", "M1: le modele choisi arrive dans les options de session");
}

// M2 : sans choix, AUCUN modele n'est impose - on laisse le defaut du SDK
// plutot que de deviner une valeur.
{
  const o = buildSessionOptions({ ...base });
  check(!("model" in o), "M2: sans choix, aucun modele n'est impose au SDK");
  const vide = buildSessionOptions({ ...base, model: "" });
  check(!("model" in vide), "M2: une valeur vide ne devient pas un modele");
}

// M3 : le reste du contrat de session n'a pas bouge avec l'extraction.
{
  const o = buildSessionOptions({ ...base, resumeSessionId: "s-1", model: "claude-opus-4-8" });
  check(o.permissionMode === "auto", "M3: permissionMode reste 'auto' (gate systematique, auto-mode 2.4)");
  check(Array.isArray(o.allowedTools) && o.allowedTools.includes("Read"), "M3: allowedTools preserve");
  check(Boolean(o.hooks?.PreToolUse), "M3: le hook PreToolUse est toujours arme");
  check(o.settingSources?.includes("project"), "M3: settingSources project (CLAUDE.md charge)");
  check(o.resume === "s-1", "M3: la reprise de session est preservee");
}

console.log(
  echecs === 0 ? "\nMODELE : M1-M3 = PASS (a sec)" : `\nMODELE : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
