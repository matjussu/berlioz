// RECETTE : rituel PostToolUse MCP-log (2.6).
//
// Prouve A SEC (sans session reelle) : la reconnaissance d'une erreur MCP, l'ecriture
// du log central (attribution slug), le SILENCE sur une reponse saine / un outil
// non-MCP (discriminant), le cablage du hook PostToolUse par le montage, et la
// FALSIFICATION (levier mcp-log-inerte : une vraie erreur MCP ne s'ecrit plus).
//
// Imports resolus au FICHIER (import.meta.url), robustes au cwd (lecon F1).
// Usage : node --test test-journal-mcp.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));

// Workspace JETABLE : jamais ~/AgentDesk. Pose AVANT l'import (cheminLogMcp le lit).
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "mcplog-"));
process.env.ROSTER_WORKSPACE = WS;

const { estErreurMcp, journaliserErreurMcp, cheminLogMcp } = await import(
  path.join(ICI, "src/mcp/journal-mcp.mjs")
);
const { buildSessionOptions } = await import(path.join(ICI, "src/agent-child.mjs"));

test.after(() => fs.rmSync(WS, { recursive: true, force: true }));

// Une vraie forme de reponse d'outil MCP en echec, telle que le SDK la remonte.
const REP_ERREUR = { content: [{ type: "text", text: "MCP error -32000: Connection closed" }], isError: true };
const REP_SAINE = { content: [{ type: "text", text: "ok, 3 resultats" }] };

// --------------------------------------------------------------------------
// D - reconnaissance + ecriture + silence (discriminant).
// --------------------------------------------------------------------------
test("D1 (reconnaissance): erreur MCP oui, reponse saine non, outil non-MCP non", () => {
  assert.equal(estErreurMcp("mcp__ctx7__query", REP_ERREUR), true);
  assert.equal(estErreurMcp("mcp__ctx7__query", REP_SAINE), false);
  // meme un outil NON-MCP dont la reponse CONTIENT le texte d'erreur n'est pas concerne
  assert.equal(estErreurMcp("Bash", { stdout: "tool_use_error simulated" }), false);
});

test("D2 (ecriture + attribution): une erreur MCP ecrit une ligne datee, slug + outil", () => {
  fs.rmSync(cheminLogMcp(), { force: true });
  const r = journaliserErreurMcp({ tool_name: "mcp__ctx7__query", tool_response: REP_ERREUR }, { slug: "claudette" });
  assert.equal(r.ecrit, true);
  const contenu = fs.readFileSync(cheminLogMcp(), "utf8");
  assert.match(contenu, /claudette/);
  assert.match(contenu, /mcp__ctx7__query/);
  assert.match(contenu, /-32000/);
  assert.match(contenu, /^\d{4}-\d{2}-\d{2}T/); // horodatage ISO en tete
});

test("D3 (silence discriminant): reponse saine et outil non-MCP n'ecrivent RIEN", () => {
  fs.rmSync(cheminLogMcp(), { force: true });
  assert.equal(journaliserErreurMcp({ tool_name: "mcp__ctx7__query", tool_response: REP_SAINE }, { slug: "x" }).ecrit, false);
  assert.equal(journaliserErreurMcp({ tool_name: "Bash", tool_response: { stdout: "rm -rf tool_use_error" } }, { slug: "x" }).ecrit, false);
  assert.equal(fs.existsSync(cheminLogMcp()), false, "aucun fichier ne doit etre cree sans vraie erreur MCP");
});

test("D4 (cwd-robuste): le chemin derive de ROSTER_WORKSPACE, pas du cwd", () => {
  assert.equal(cheminLogMcp(), path.join(WS, "logs", "mcp-errors.log"));
});

// --------------------------------------------------------------------------
// M - le MONTAGE cable bien le hook PostToolUse, et il ecrit sur une erreur MCP.
// --------------------------------------------------------------------------
test("M1 (montage): buildSessionOptions cable PostToolUse, et le hook journalise", async () => {
  fs.rmSync(cheminLogMcp(), { force: true });
  const agentDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcplog-agent-"));
  try {
    const opts = buildSessionOptions({
      agentDir,
      mySlug: "vera",
      peerLine: "Aucun autre agent.",
      tools: ["Read"],
      busServer: {},
      preToolUseGate: async () => ({ continue: true }),
      rappelHook: null,
      buildEnv: () => ({}),
      onStderr: () => {},
      resumeSessionId: undefined,
      model: "claude-opus-4-8",
      effort: null,
      serveursMcp: {},
      strictMcp: true,
      outilsProjet: false,
    });
    const hook = opts.hooks?.PostToolUse?.[0]?.hooks?.[0];
    assert.equal(typeof hook, "function", "le montage doit cabler un hook PostToolUse");
    const out = await hook({ tool_name: "mcp__telegram__send", tool_response: REP_ERREUR });
    assert.deepEqual(out, { continue: true }, "le hook n'influe jamais sur le tour");
    const contenu = fs.readFileSync(cheminLogMcp(), "utf8");
    assert.match(contenu, /vera/, "l'attribution du montage (slug) doit apparaitre");
    assert.match(contenu, /mcp__telegram__send/);
  } finally {
    fs.rmSync(agentDir, { recursive: true, force: true });
  }
});

// --------------------------------------------------------------------------
// F - Falsification (regle 9) par levier, en sous-process (env lu au chargement).
//     Controle positif D2 ci-dessus : SANS levier, la meme erreur S'ECRIT.
//     Donc un rouge ici prouve le levier, pas une entree cassee.
// --------------------------------------------------------------------------
test("F1 (levier mcp-log-inerte): une VRAIE erreur MCP ne s'ecrit plus -> detecte", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcplog-sab-"));
  try {
    const script = `
      process.env.ROSTER_WORKSPACE = ${JSON.stringify(dir)};
      const { journaliserErreurMcp, cheminLogMcp } = await import(${JSON.stringify(path.join(ICI, "src/mcp/journal-mcp.mjs"))});
      import fs from "node:fs";
      const rep = { content: [{ type: "text", text: "MCP error -32000: Connection closed" }], isError: true };
      const r = journaliserErreurMcp({ tool_name: "mcp__ctx7__query", tool_response: rep }, { slug: "z" });
      if (!r.sabote) { console.error("levier inactif : sabote=" + r.sabote); process.exit(1); }
      if (fs.existsSync(cheminLogMcp())) { console.error("log ecrit malgre sabotage"); process.exit(1); }
      process.exit(0);
    `;
    execFileSync("node", ["--input-type=module", "-e", script], {
      env: { ...process.env, ROSTER_SABOTAGE: "mcp-log-inerte" },
      stdio: "pipe",
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
