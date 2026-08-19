// RECETTE : plugins et skills PAR AGENT (2.7, ordre 1224).
//
// Prouve : la donnée éditable (registre workspace), la résolution de version, le
// montage des options.plugins et du skillOverrides, et SURTOUT - déclaré !=
// CHARGÉ : le contexte d'un plugin hors-liste n'est PAS chargé (pas juste
// inerte). Plus la propriété UX de Matteo : l'assignation écrite est RELUE à un
// montage SUIVANT (tu décides une fois, ça tient à chaque session).
//
// À SEC pour la donnée/montage ; LIVE (vraie session, decor-gate) pour la preuve
// de contexte. Imports résolus au FICHIER (import.meta.url), robuste au cwd (F1).
// Usage : node --test test-skills-plugins-par-agent.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { query } from "@anthropic-ai/claude-agent-sdk";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));

// Workspace JETABLE pour la donnée : jamais ~/AgentDesk.
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "sp-recette-"));
process.env.ROSTER_WORKSPACE = WS;

const {
  optionsPluginsDe,
  cheminPlugin,
  reglagesSkillsDe,
  ecrireAttributionSp,
  pluginsSkillsDe,
  lireAttributionsSp,
  cheminAttributionsSp,
  CATALOGUE_PLUGINS,
} = await import(path.join(ICI, "src/mcp/skills-plugins-par-agent.mjs"));
const { garantirSkillsSelectifs } = await import(path.join(ICI, "src/mcp/isolation.mjs"));

test.after(() => fs.rmSync(WS, { recursive: true, force: true }));

// --------------------------------------------------------------------------
// D - donnée + résolution de version.
// --------------------------------------------------------------------------
test("D1: cheminPlugin résout le dossier VERSIONNÉ actif (pas le parent)", () => {
  const p = cheminPlugin("vercel");
  assert.ok(p, "vercel doit se résoudre");
  assert.match(p, /vercel\/[^/]+$/, "le path doit pointer un sous-dossier VERSIONNÉ");
});

test("D2: défaut claudette (5 plugins) tous résolus, 0 manquant", () => {
  fs.rmSync(cheminAttributionsSp(), { force: true });
  const o = optionsPluginsDe("claudette");
  assert.equal(o.manquants.length, 0, `manquants: ${JSON.stringify(o.manquants)}`);
  assert.equal(o.plugins.length, 5);
  for (const e of o.plugins) assert.equal(e.type, "local");
});

test("D3: ecrireAttributionSp persiste dans le JSON workspace, relu ensuite", () => {
  fs.rmSync(cheminAttributionsSp(), { force: true });
  ecrireAttributionSp("dev-x", { plugins: ["vercel"], disableBundled: true, skillsOff: ["animejs"] });
  assert.deepEqual(pluginsSkillsDe("dev-x"), { plugins: ["vercel"], disableBundled: true, skillsOff: ["animejs"] });
  // relu du disque par une nouvelle lecture
  assert.deepEqual(lireAttributionsSp()["dev-x"].plugins, ["vercel"]);
});

test("D4 (anti-typo): un plugin hors catalogue est REFUSÉ", () => {
  assert.throws(() => ecrireAttributionSp("dev-x", { plugins: ["plugin-fantome"] }), /inconnu du catalogue/);
});

test("D5 (JSON illisible ne fait rien ouvrir): retombe sur les défauts", () => {
  fs.writeFileSync(cheminAttributionsSp(), "{ pas du json");
  assert.deepEqual(lireAttributionsSp().claudette.plugins.sort(), Object.keys({ vercel: 1, "frontend-design": 1, context7: 1, superpowers: 1, "mattpocock-skills": 1 }).sort());
  fs.rmSync(cheminAttributionsSp(), { force: true });
});

test("R1: reglagesSkillsDe dérive skillOverrides + disableBundledSkills du registre", () => {
  fs.rmSync(cheminAttributionsSp(), { force: true });
  ecrireAttributionSp("dev-y", { plugins: [], disableBundled: true, skillsOff: ["animejs", "lottie"] });
  assert.deepEqual(reglagesSkillsDe("dev-y"), {
    disableBundledSkills: true,
    skillOverrides: { animejs: "off", lottie: "off" },
  });
});

test("M1: garantirSkillsSelectifs écrit le settings, fusion préservée, retire le périmé", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sp-mont-"));
  try {
    fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".claude", "settings.json"), JSON.stringify({ garde: 1 }) + "\n");
    ecrireAttributionSp("dev-z", { plugins: [], disableBundled: true, skillsOff: ["animejs"] });
    assert.equal(garantirSkillsSelectifs(dir, "dev-z").etat, "pose");
    let s = JSON.parse(fs.readFileSync(path.join(dir, ".claude", "settings.json"), "utf8"));
    assert.equal(s.disableBundledSkills, true);
    assert.deepEqual(s.skillOverrides, { animejs: "off" });
    assert.equal(s.garde, 1, "fusion préservée");
    // on retire tout du registre -> les clés doivent DISPARAÎTRE
    ecrireAttributionSp("dev-z", { plugins: [], disableBundled: false, skillsOff: [] });
    garantirSkillsSelectifs(dir, "dev-z");
    s = JSON.parse(fs.readFileSync(path.join(dir, ".claude", "settings.json"), "utf8"));
    assert.equal(s.disableBundledSkills, undefined);
    assert.equal(s.skillOverrides, undefined);
    assert.equal(s.garde, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --------------------------------------------------------------------------
// LIVE - déclaré != CHARGÉ (contexte). Le témoin = init.plugins/skills.
// --------------------------------------------------------------------------
async function initMonte(slug, extra = {}) {
  // Reproduit le montage : settingSources:["project"] + options.plugins du registre.
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "sp-live-"));
  async function* p() {
    yield { type: "user", message: { role: "user", content: "ok" } };
  }
  const q = query({
    prompt: p(),
    options: { cwd, maxTurns: 1, settingSources: ["project"], plugins: optionsPluginsDe(slug).plugins, ...extra },
  });
  const garde = new Promise((_, r) => setTimeout(() => r(new Error("no-init")), 50000));
  try {
    const init = await Promise.race([
      (async () => {
        for await (const m of q) if (m.type === "system" && m.subtype === "init") return m;
      })(),
      garde,
    ]);
    return { plugins: (init.plugins || []).map((x) => x.name), skills: init.skills || [] };
  } finally {
    try {
      await Promise.race([q.interrupt?.(), new Promise((r) => setTimeout(r, 2000))]);
    } catch {}
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}

let DECOR = null;
try {
  DECOR = await initMonte("__decor-inconnu__"); // agent inconnu -> 0 plugin
} catch {
  DECOR = null;
}
const mesurable = DECOR !== null;

test("L1 (défaut = rien chargé): un agent INCONNU du registre charge 0 plugin", { skip: !mesurable }, () => {
  assert.equal(DECOR.plugins.length, 0, `un agent inconnu charge des plugins: ${JSON.stringify(DECOR.plugins)}`);
});

test("L2 (opt-in charge le CONTEXTE): claudette charge SES plugins ET leurs skills", { skip: !mesurable }, async () => {
  fs.rmSync(cheminAttributionsSp(), { force: true }); // défauts claudette
  const r = await initMonte("claudette");
  assert.ok(r.plugins.includes("vercel"), `vercel pas chargé (${JSON.stringify(r.plugins)})`);
  // le CONTEXTE (skills du plugin) est chargé, pas juste le nom
  assert.ok(r.skills.some((s) => s.startsWith("vercel:")), "les skills de vercel ne sont pas chargés");
  // FALSIFICATION contexte : un plugin HORS liste de claudette n'est PAS chargé
  assert.ok(!r.plugins.includes("figma"), "figma chargé alors que hors-liste de claudette");
  assert.ok(!r.skills.some((s) => s.startsWith("figma:")), "des skills figma chargés hors-liste : contexte non séparé");
});

test("L3 (Matteo, persistance): une assignation écrite est RELUE à un montage SUIVANT", { skip: !mesurable }, async () => {
  // On part d'un agent dev-persist SANS figma, on l'assigne, on RE-MONTE.
  fs.rmSync(cheminAttributionsSp(), { force: true });
  ecrireAttributionSp("dev-persist", { plugins: ["superpowers"] });
  const avant = await initMonte("dev-persist");
  assert.ok(!avant.plugins.includes("vercel"), "vercel déjà là avant assignation");
  assert.ok(avant.plugins.includes("superpowers"), "superpowers absent au départ");
  // ASSIGNATION (le geste de Matteo), écrite au registre
  ecrireAttributionSp("dev-persist", { plugins: ["superpowers", "vercel"] });
  // NOUVEAU montage (nouvelle session) : le registre est RELU, vercel chargé.
  const apres = await initMonte("dev-persist");
  assert.ok(apres.plugins.includes("vercel"), "vercel pas chargé au montage suivant : l'assignation n'a PAS tenu");
  assert.ok(apres.plugins.includes("superpowers"), "superpowers perdu");
});

// --------------------------------------------------------------------------
// F - Falsification (règle 9) par levier, en sous-process (env lu au chargement).
// --------------------------------------------------------------------------
test("F1 (levier skills-selectifs-absents): le montage skills ne fait plus rien -> détecté", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sp-sab-"));
  try {
    const script = `
      import { garantirSkillsSelectifs } from ${JSON.stringify(path.join(ICI, "src/mcp/isolation.mjs"))};
      import fs from "node:fs"; import path from "node:path";
      const r = garantirSkillsSelectifs(${JSON.stringify(dir)}, "dev-y");
      if (!r.sabote) { console.error("levier inactif"); process.exit(1); }
      if (fs.existsSync(path.join(${JSON.stringify(dir)}, ".claude", "settings.json"))) { console.error("settings écrit malgré sabotage"); process.exit(1); }
      process.exit(0);
    `;
    execFileSync("node", ["--input-type=module", "-e", script], {
      env: { ...process.env, ROSTER_SABOTAGE: "skills-selectifs-absents" },
      stdio: "pipe",
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
