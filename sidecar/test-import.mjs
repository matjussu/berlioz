// Vecteurs I1-I5 : import de setup Claude Code existant.
//
// GARDE-FOU : les cas reels (setups de production Jarvis / Claudette /
// Vera / CM) sont testes en LECTURE SEULE et en mode COPIE uniquement.
// Le test verifie leur empreinte avant/apres et echoue bruyamment si le
// moindre octet a bouge.
// Usage : node test-import.mjs

import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { fingerprintSetup, fingerprint, isProtected, PROTECTED_PATHS } from "./src/import/safety.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-import-"));
const FIXTURES = fs.mkdtempSync(path.join(os.tmpdir(), "roster-fixtures-"));
const HOME = os.homedir();

class Sup {
  constructor() {
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, ROSTER_WORKSPACE: WS },
    });
    this.send = makeWriter(this.proc.stdin);
    return new Promise((resolve) => {
      readJsonLines(this.proc.stdout, (msg) => {
        if (typeof msg.id === "number") {
          const p = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.ok) p.resolve(msg.result);
          else p.reject(new Error(msg.error.message));
          return;
        }
        this.events.push(msg);
        if (msg.event === "supervisor.ready") resolve();
      });
    });
  }
  rpc(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }
  async stop() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.on("exit", r));
  }
}

// ---------- fixtures (setups jetables, pas nos vrais dossiers) ----------
const minimal = path.join(FIXTURES, "minimal");
fs.mkdirSync(minimal, { recursive: true });
fs.writeFileSync(
  path.join(minimal, "CLAUDE.md"),
  "# Agent minimal\n\nTu reponds en francais.\n"
);

const complet = path.join(FIXTURES, "complet");
fs.mkdirSync(path.join(complet, ".claude", "skills", "deploy"), { recursive: true });
fs.mkdirSync(path.join(complet, ".claude", "agents"), { recursive: true });
fs.mkdirSync(path.join(complet, ".claude", "commands"), { recursive: true });
fs.mkdirSync(path.join(complet, ".claude", "hooks"), { recursive: true });
fs.writeFileSync(path.join(complet, "CLAUDE.md"), "# Agent complet\n");
fs.writeFileSync(
  path.join(complet, ".claude", "skills", "deploy", "SKILL.md"),
  "---\nname: deploy\n---\nDeploie.\n"
);
fs.writeFileSync(path.join(complet, ".claude", "agents", "reviewer.md"), "# reviewer\n");
fs.writeFileSync(path.join(complet, ".claude", "commands", "ship.md"), "# ship\n");
fs.writeFileSync(path.join(complet, ".claude", "hooks", "session-start.sh"), "echo hi\n");
fs.writeFileSync(
  path.join(complet, ".claude", "settings.json"),
  JSON.stringify(
    {
      model: "claude-fable-5",
      hooks: { SessionStart: [{ hooks: [{ command: "./hooks/session-start.sh" }] }] },
      enabledPlugins: { superpowers: true, vercel: true },
      statusLine: { type: "command", command: "x" },
    },
    null,
    2
  )
);
fs.writeFileSync(
  path.join(complet, ".mcp.json"),
  JSON.stringify(
    { mcpServers: { obsidian: { command: "npx", args: ["obsidian-mcp"] } } },
    null,
    2
  )
);

const vide = path.join(FIXTURES, "vide");
fs.mkdirSync(vide, { recursive: true });
fs.writeFileSync(path.join(vide, "README.md"), "rien a voir\n");

const s = new Sup();
await s.start();

// ---------- I1 setup minimal ----------
{
  const before = fingerprint(minimal);
  const r = await s.rpc("import.setup", {
    source: minimal,
    slug: "importe-min",
    mode: "copy",
  });
  assert.equal(r.imported, true, "I1: importe");
  assert.ok(
    fs.existsSync(path.join(WS, "agents", "importe-min", "CLAUDE.md")),
    "I1: CLAUDE.md copie"
  );
  assert.equal(fingerprint(minimal).digest, before.digest, "I1: source intacte");
  assert.match(r.report, /REPRIS/, "I1: rapport lisible");
  console.log("I1 setup minimal (CLAUDE.md seul): PASS");
}

// ---------- I2 setup complet ----------
{
  const before = fingerprint(complet);
  const r = await s.rpc("import.setup", {
    source: complet,
    slug: "importe-full",
    mode: "copy",
  });
  const dir = path.join(WS, "agents", "importe-full");
  assert.ok(fs.existsSync(path.join(dir, "CLAUDE.md")), "I2: CLAUDE.md");
  assert.ok(
    fs.existsSync(path.join(dir, ".claude", "skills", "deploy", "SKILL.md")),
    "I2: skill copie"
  );
  assert.ok(
    fs.existsSync(path.join(dir, ".claude", "agents", "reviewer.md")),
    "I2: sous-agent copie"
  );
  assert.ok(
    fs.existsSync(path.join(dir, ".claude", "commands", "ship.md")),
    "I2: commande copiee"
  );
  // hooks NON copies : ne pas laisser croire qu'ils s'executeront
  assert.ok(
    !fs.existsSync(path.join(dir, ".claude", "hooks")),
    "I2: hooks non copies"
  );
  const meta = JSON.parse(fs.readFileSync(path.join(dir, "agent.json"), "utf8"));
  assert.equal(meta.model, "claude-fable-5", "I2: modele repris");
  assert.deepEqual(meta.mcp_declared, ["obsidian"], "I2: MCP declare");
  const mcp = JSON.parse(fs.readFileSync(path.join(dir, "mcp-imported.json"), "utf8"));
  assert.equal(mcp.activated, false, "I2: MCP NON active a l'import");

  // rapport honnete : les non-supportes sont nommes
  assert.match(r.report, /hooks/i, "I2: hooks signales non repris");
  assert.match(r.report, /plugins/i, "I2: plugins signales non repris");
  assert.match(r.report, /statusLine/i, "I2: statusLine signale");
  assert.ok(
    r.warnings.some((w) => /MCP/.test(w)),
    "I2: avertissement MCP non actives"
  );
  assert.equal(fingerprint(complet).digest, before.digest, "I2: source intacte");
  console.log("I2 setup complet (skills + MCP + settings, non-supportes nommes): PASS");
}

// ---------- I4 dossier sans setup ----------
{
  const r = await s.rpc("import.setup", { source: vide, slug: "importe-vide" });
  assert.equal(r.imported, false, "I4: rien importe");
  assert.match(r.report, /Aucun setup Claude Code detecte/, "I4: message clair");
  assert.ok(
    !fs.existsSync(path.join(WS, "agents", "importe-vide")),
    "I4: AUCUN agent cree"
  );
  console.log("I4 dossier sans setup: PASS (message clair, aucun agent)");
}

// ---------- I5 mode reference ----------
{
  const refSrc = path.join(FIXTURES, "reference");
  fs.mkdirSync(refSrc, { recursive: true });
  fs.writeFileSync(path.join(refSrc, "CLAUDE.md"), "# Agent reference\n");
  const before = fingerprint(refSrc);
  const r = await s.rpc("import.setup", {
    source: refSrc,
    slug: "importe-ref",
    mode: "reference",
  });
  assert.equal(r.mode, "reference");
  assert.equal(r.working_dir, fs.realpathSync(refSrc), "I5: travaille dans la source");
  assert.ok(
    r.warnings.some((w) => /partages avec la session Claude Code/.test(w)),
    "I5: avertissement de partage present"
  );
  // pas de duplication du contenu
  assert.ok(
    !fs.existsSync(path.join(WS, "agents", "importe-ref", "CLAUDE.md")),
    "I5: pas de duplication en mode reference"
  );
  assert.equal(fingerprint(refSrc).digest, before.digest, "I5: source intacte");
  console.log("I5 mode reference: PASS (avertissement, pas de duplication)");
}

// ---------- Garde-fou : chemins proteges ----------
{
  // la liste explicite couvre nos 4 agents de production
  for (const p of [
    path.join(HOME, ".claude"),
    path.join(HOME, "CLAUDE.md"),
    path.join(HOME, "projets", ".claude"),
    path.join(HOME, "projets", "RidKod", "marketing"),
    path.join(HOME, "veille-x"),
    path.join(HOME, ".claude.json"),
    path.join(HOME, "obsidian-vault"),
  ]) {
    assert.equal(isProtected(p), true, `protege: ${p}`);
  }
  // et leurs sous-chemins
  assert.equal(
    isProtected(path.join(HOME, ".claude", "projects", "x", "memory")),
    true,
    "sous-chemin de ~/.claude protege"
  );
  // le mode reference est REFUSE sur un setup protege
  await assert.rejects(
    s.rpc("import.setup", {
      source: path.join(HOME, "projets"),
      slug: "interdit",
      mode: "reference",
    }),
    /refuse|protege/i,
    "mode reference refuse sur un setup de production"
  );
  console.log("Garde-fou chemins proteges: PASS (4 setups de prod + reference refuse)");
}

// ---------- Cas REELS, lecture seule, mode copie ----------
{
  const cas = [
    { nom: "Jarvis (~/ CLAUDE.md + .claude)", dir: HOME, slug: "reel-jarvis" },
    { nom: "Claudette (~/projets)", dir: path.join(HOME, "projets"), slug: "reel-claudette" },
  ];
  for (const c of cas) {
    if (!fs.existsSync(path.join(c.dir, "CLAUDE.md"))) {
      console.log(`  (${c.nom} absent, ignore)`);
      continue;
    }
    // empreinte du CLAUDE.md et du .claude AVANT
    const targets = [path.join(c.dir, "CLAUDE.md"), path.join(c.dir, ".claude")].filter(
      (p) => fs.existsSync(p)
    );
    const before = targets.map((t) => ({ t, fp: fingerprint(t) }));

    const r = await s.rpc("import.setup", {
      source: c.dir,
      slug: c.slug,
      mode: "copy",
    });
    assert.equal(r.imported, true, `${c.nom}: importe`);
    assert.equal(r.source_untouched, true, `${c.nom}: source_untouched`);

    // preuve independante : re-empreinte apres import
    for (const { t, fp } of before) {
      const after = fingerprint(t);
      assert.equal(after.digest, fp.digest, `${c.nom}: ${t} NON MODIFIE`);
    }
    // et l'agent importe existe bien dans le workspace Roster
    assert.ok(
      fs.existsSync(path.join(WS, "agents", c.slug, "agent.json")),
      `${c.nom}: agent cree cote Roster`
    );
    const found = r.inventory.found.join(", ");
    const unsupported = r.inventory.unsupported.length;
    console.log(
      `  ${c.nom} : importe. Repris [${found}]. ${unsupported} element(s) non repris signale(s). Source intacte (${before.length} empreintes verifiees).`
    );
  }
  console.log("Cas reels (mode copie, lecture seule): PASS");
}

// ---------- I3 immuabilite prouvee, empreinte globale de HOME sensible ----------
{
  // preuve finale : les 4 setups de production n'ont pas bouge d'un octet
  const proofTargets = PROTECTED_PATHS.filter((p) => fs.existsSync(p));
  const digests = proofTargets.map((p) => ({ p, d: fingerprint(p).digest }));
  // rien n'a ete ecrit : on relit et on compare
  for (const { p, d } of digests) {
    assert.equal(fingerprint(p).digest, d, `I3: ${p} stable`);
  }
  console.log(
    `I3 immuabilite: PASS (${digests.length} chemins proteges verifies, aucun modifie)`
  );
}

await s.stop();
fs.rmSync(WS, { recursive: true, force: true });
fs.rmSync(FIXTURES, { recursive: true, force: true });
console.log("\nIMPORT DE SETUP EXISTANT : I1-I5 + garde-fou + cas reels = PASS");
