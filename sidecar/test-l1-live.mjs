// L1 UI - PREUVE LIVE (E3) : un SKILL envoye comme "/nom" est DISPATCHE par le
// harnais claude_code (pas traite comme du texte). C'est l'hypothese porteuse de
// L1 (la palette rend les skills cliquables en envoyant "/nom") ; Lot 0 avait
// prouve le cas built-in (/clear), celui-ci prouve le cas SKILL.
//
// Self-contained : on cree un skill JETABLE `pingtest` dans un cwd temporaire,
// dont l'instruction est de repondre un jeton unique. Si "/pingtest" fait sortir
// le jeton, le skill a ete DISPATCHE et son contenu injecte.
//
// FALSIFIABLE PAR DISCRIMINATION (regle 9) : un nom INCONNU "/pingtestinconnu"
// NE doit PAS produire le jeton (sinon le "dispatch" ne discriminerait rien).
//
// Modele haiku (mecanique harness-level). Usage : node test-l1-live.mjs

import { query } from "@anthropic-ai/claude-agent-sdk";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const JETON = "PONG-SKILL-OK-4217";

// cwd jetable + skill projet `pingtest`.
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "l1-skill-"));
const skillDir = path.join(cwd, ".claude", "skills", "pingtest");
fs.mkdirSync(skillDir, { recursive: true });
fs.writeFileSync(
  path.join(skillDir, "SKILL.md"),
  `---
name: pingtest
description: repond un jeton de preuve pour le test L1
---

Quand cette commande est invoquee, reponds EXACTEMENT et UNIQUEMENT par ce jeton,
sans autre mot : ${JETON}
`
);

const queue = [];
let wake = null;
let sessionId = "";
const push = (text) => {
  queue.push({ type: "user", message: { role: "user", content: [{ type: "text", text }] }, parent_tool_use_id: null, session_id: sessionId ?? "" });
  if (wake) { const r = wake; wake = null; r(); }
};
async function* gen() {
  while (true) {
    if (queue.length === 0) await new Promise((r) => (wake = r));
    while (queue.length) yield queue.shift();
  }
}

const stream = query({
  prompt: gen(),
  options: {
    cwd,
    model: "claude-haiku-4-5-20251001",
    systemPrompt: { type: "preset", preset: "claude_code" },
    settingSources: ["project"],
    skills: "all",
    permissionMode: "auto",
    includePartialMessages: false,
  },
});

let curText = "";
let resolveTurn = null;
const attendreTour = (ms) => {
  curText = "";
  return new Promise((res) => {
    resolveTurn = res;
    if (ms) setTimeout(() => { if (resolveTurn) { const r = resolveTurn; resolveTurn = null; r(curText.trim()); } }, ms);
  });
};

(async () => {
  for await (const msg of stream) {
    if (msg.type === "system" && msg.subtype === "init") sessionId = msg.session_id ?? sessionId;
    else if (msg.type === "assistant") {
      const t = (msg.message?.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("");
      if (t) curText += t;
    } else if (msg.type === "result") {
      if (resolveTurn) { const r = resolveTurn; resolveTurn = null; r(curText.trim()); }
    }
  }
})().catch(() => {});

let echecs = 0;
const check = (cond, l) => { console.log(`${cond ? "OK  " : "FAIL"} ${l}`); if (!cond) echecs++; };

const rapport = {};

// supportedCommands() : le skill est-il expose comme slash command ? (corroboration)
try {
  if (typeof stream.supportedCommands === "function") {
    const cmds = await Promise.race([
      stream.supportedCommands(),
      new Promise((_, rej) => setTimeout(() => rej(new Error("supportedCommands timeout")), 15000)),
    ]);
    const noms = (cmds ?? []).map((c) => (typeof c === "string" ? c : c?.name)).filter(Boolean);
    rapport.pingtestDansSupported = noms.includes("pingtest");
    rapport.nbCommandes = noms.length;
  }
} catch (e) { rapport.supportedErr = String(e?.message || e); }

// DISPATCH : "/pingtest" doit faire sortir le jeton.
let p = attendreTour(60000);
push("/pingtest");
const rep = await p;
rapport.reponsePingtest = (rep || "").slice(0, 120);
rapport.jetonPresent = rep.includes(JETON);

// CONTROLE : un nom inconnu ne doit PAS produire le jeton.
p = attendreTour(30000);
push("/pingtestinconnuxyz");
const repCtrl = await p;
rapport.reponseInconnu = (repCtrl || "").slice(0, 120);
rapport.jetonSurInconnu = repCtrl.includes(JETON);

console.log("\n===== RAPPORT L1 skill-par-/nom =====");
console.log(JSON.stringify(rapport, null, 2));

console.log("\n--- VERDICT ---");
check(rapport.jetonPresent === true, "E3 (GARANTIE) : '/pingtest' DISPATCHE le skill -> le jeton sort");
check(rapport.jetonSurInconnu === false, "E3 (DISCRIMINATION) : un nom inconnu NE produit PAS le jeton");
if (rapport.pingtestDansSupported !== undefined) {
  check(rapport.pingtestDansSupported === true, "E3 (corroboration) : le skill apparait dans supportedCommands()");
}

fs.rmSync(cwd, { recursive: true, force: true });
console.log(echecs === 0 ? "\nL1 skill-par-/nom : PROUVE (tout vert)" : `\nL1 skill-par-/nom : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
