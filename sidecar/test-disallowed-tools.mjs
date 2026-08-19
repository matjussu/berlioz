// RECETTE : isolation structurelle par disallowedTools (pont phase 2).
//
// Prouve A SEC que le montage PASSE disallowedTools au SDK (qui les RETIRE de la
// dispo du modele - doc SDK, structurel), que le defaut vide ne restreint RIEN
// (autres agents intacts), et - falsification regle 9 - que le levier
// disallowed-tools-ignore fait DISPARAITRE la restriction (les outils
// reapparaitraient). La preuve "Bash absent de l'init" + "ecriture bloquee" est
// LIVE (mesuree sur l'hebergee) et de la main de Jarvis ; ici on prouve le
// cablage, deterministe et gratuit.
//
// Imports resolus au FICHIER (import.meta.url), robustes au cwd (lecon F1).
// Usage : node --test test-disallowed-tools.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const { buildSessionOptions } = await import(path.join(ICI, "src/agent-child.mjs"));

const LISTE = ["Bash", "Write", "Edit", "MultiEdit", "NotebookEdit", "Task"];

function opts(disallowedTools) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dt-"));
  try {
    return buildSessionOptions({
      agentDir: dir,
      mySlug: "hebergee",
      peerLine: "Aucun autre agent.",
      tools: ["Read", "Glob", "Grep"],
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
      disallowedTools,
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("D1: le montage PASSE disallowedTools au SDK (structurel)", () => {
  const o = opts(LISTE);
  assert.deepEqual(o.disallowedTools, LISTE);
});

test("D2 (defaut = pleine capacite): liste vide -> AUCUNE cle disallowedTools", () => {
  const o = opts([]);
  assert.equal(o.disallowedTools, undefined, "un agent sans restriction ne doit PAS porter disallowedTools");
});

test("D3: n'ecrase pas allowedTools ni le reste (init/memoire non touches)", () => {
  const o = opts(LISTE);
  assert.deepEqual(o.allowedTools, ["Read", "Glob", "Grep"]);
  assert.equal(o.permissionMode, "auto"); // Y2 intact
  assert.ok(o.systemPrompt, "systemPrompt (memoire/identite) present");
});

test("F1 (levier disallowed-tools-ignore): la restriction DISPARAIT -> detecte", () => {
  const script = `
    const { buildSessionOptions } = await import(${JSON.stringify(path.join(ICI, "src/agent-child.mjs"))});
    import fs from "node:fs"; import os from "node:os"; import path from "node:path";
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dt-sab-"));
    const o = buildSessionOptions({
      agentDir: dir, mySlug: "h", peerLine: "", tools: ["Read"], busServer: {},
      preToolUseGate: async () => ({ continue: true }), rappelHook: null,
      buildEnv: () => ({}), onStderr: () => {}, model: "claude-opus-4-8", effort: null,
      serveursMcp: {}, strictMcp: true, outilsProjet: false,
      disallowedTools: ["Bash", "Write", "Edit"],
    });
    fs.rmSync(dir, { recursive: true, force: true });
    if (o.disallowedTools !== undefined) { console.error("restriction TOUJOURS active malgre le levier: " + JSON.stringify(o.disallowedTools)); process.exit(1); }
    process.exit(0);
  `;
  execFileSync("node", ["--input-type=module", "-e", script], {
    env: { ...process.env, ROSTER_SABOTAGE: "disallowed-tools-ignore" },
    stdio: "pipe",
  });
});
