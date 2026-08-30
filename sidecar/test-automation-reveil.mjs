// GATE E2E R2 : le REVEIL Opt2, sur le SUPERVISOR REEL (spawn, WS temp isole,
// enfant cold-start-child sans SDK). C'est la preuve qui manquait a R0 : une
// automatisation declenchee REVEILLE un agent ARRETE (startAgent = bouton
// demarrer, hors D2) et il CONSOMME l'order dispatche.
//
//   HAPPY : auto (mission -> jarvis ARRETE) -> automation.run -> jarvis demarre
//     ET consomme un envelope de type order.
//   FALSIF automation-skip-startagent : jarvis NE demarre PAS, MAIS l'order est
//     persiste en inbox (no-loss, rattrapage) - le reveil est bien porteur.
//
// Usage : node test-automation-reveil.mjs

import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const CHILD = path.join(__dirname, "test/cold-start-child.mjs");

class Sup {
  constructor(extraEnv = {}) {
    this.extraEnv = extraEnv;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
  }
  start(WS) {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_POLL_INTERVAL_MS: "200", ROSTER_CHILD_PATH: CHILD, ...this.extraEnv },
    });
    this.send = makeWriter(this.proc.stdin);
    readJsonLines(this.proc.stdout, (m) => {
      if (typeof m.id === "number") {
        const p = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (p) (m.ok ? p.resolve(m.result) : p.reject(new Error(m.error?.message || JSON.stringify(m))));
        return;
      }
      this.events.push(m);
    });
    return this.wait((m) => m.event === "supervisor.ready", 15_000, "ready");
  }
  rpc(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }
  wait(pred, ms = 12_000, label = "") {
    const hit = this.events.find(pred);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout ${label}`)), ms);
      const iv = setInterval(() => {
        const h = this.events.find(pred);
        if (h) { clearInterval(iv); clearTimeout(timer); resolve(h); }
      }, 40);
    });
  }
  async stop() { this.proc.stdin.end(); await new Promise((r) => this.proc.on("exit", r)); }
}

const mkws = (label) => fs.mkdtempSync(path.join(os.tmpdir(), `roster-autoreveil-${label}-`));
const mkAgent = (WS, slug) => {
  const d = path.join(WS, "agents", slug);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, "agent.json"), JSON.stringify({ slug, name: slug, description: `${slug} test`, allowed_tools: ["Read"], last_session_id: null }));
};
const journal = (WS, slug) => {
  const p = path.join(WS, `cs-${slug}.jsonl`);
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
};
const inboxLen = (WS, area, slug) => {
  const p = path.join(WS, area, slug, "bus", "inbox.jsonl");
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8").split("\n").filter(Boolean).length : 0;
};
const settle = (ms) => new Promise((r) => setTimeout(r, ms));
const pollJournal = async (WS, slug, pred, ms = 12_000) => {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const j = journal(WS, slug);
    if (j.some(pred)) return j;
    await settle(100);
  }
  return null;
};

let failed = false;
const check = (label, fn) => {
  try { fn(); console.log(`${label}: PASS`); }
  catch (e) { failed = true; console.error(`${label}: FAIL -> ${e.message}`); }
};

const AUTO = { slug: "news", mission: "resume les news tech", agents: ["jarvis"], schedule: { type: "interval", every_minutes: 30 } };

// ---------- 1. HAPPY : reveil d'un agent ARRETE + consommation de l'order ----
{
  const WS = mkws("happy");
  mkAgent(WS, "jarvis"); // jarvis existe mais N'EST PAS demarre
  const s = new Sup();
  await s.start(WS);
  await s.rpc("automation.create", AUTO);
  const r = await s.rpc("automation.run", { slug: "news", manuel: true });
  const cj = await pollJournal(WS, "jarvis", (e) => e.type === "bus-in" && e.etype === "order", 15_000);

  check("GATE - l'auto a dispatche un order (dispatched + 1 order_id)", () => {
    assert.equal(r.dispatched, true, "dispatched");
    assert.ok(Array.isArray(r.order_ids) && r.order_ids.length === 1, "un order_id");
  });
  check("GATE - jarvis ARRETE a demarre (startAgent = bouton demarrer, hors D2)", () => {
    assert.ok(journal(WS, "jarvis").some((e) => e.type === "start"), "jarvis a demarre");
  });
  check("GATE - jarvis a CONSOMME l'order dispatche par l'automatisation", () => {
    assert.ok(cj, "jarvis a consomme un envelope de type order");
  });
  await s.stop();
}

// ---------- 2. FALSIF automation-skip-startagent : pas de reveil, mais no-loss
{
  const WS = mkws("falsif");
  mkAgent(WS, "jarvis");
  const s = new Sup({ ROSTER_SABOTAGE: "automation-skip-startagent" });
  await s.start(WS);
  await s.rpc("automation.create", AUTO);
  await s.rpc("automation.run", { slug: "news", manuel: true });
  await settle(3000);

  check("FALSIF skip-startagent - jarvis NE demarre PAS (reste eteint)", () => {
    assert.equal(journal(WS, "jarvis").length, 0, "jarvis n'a pas tourne");
  });
  check("FALSIF skip-startagent - MAIS l'order est persiste en inbox (no-loss, rattrapage)", () => {
    assert.ok(inboxLen(WS, "agents", "jarvis") >= 1, "order en inbox, redelivrable au reveil ulterieur");
  });
  await s.stop();
}

// ---------- 3. TICK : le planificateur declenche une auto DUE, sans run manuel
// Preuve que le tick (setInterval unref) fait le travail de bout en bout : une
// automatisation ACTIVE et due est declenchee toute seule, l'agent arrete est
// reveille et consomme l'order. Tick court (300 ms) pour la vitesse du test.
{
  const WS = mkws("tick");
  mkAgent(WS, "jarvis");
  const s = new Sup({ ROSTER_AUTOMATION_TICK_MS: "300" });
  await s.start(WS);
  await s.rpc("automation.create", AUTO);
  await s.rpc("automation.toggle", { slug: "news", actif: true }); // ACTIVE -> due des le 1er tick (jamais reussi)
  // AUCUN automation.run manuel : c'est le TICK qui doit declencher.
  const cj = await pollJournal(WS, "jarvis", (e) => e.type === "bus-in" && e.etype === "order", 15_000);
  check("TICK - le planificateur declenche une auto ACTIVE due, sans run manuel", () => {
    assert.ok(cj, "jarvis reveille + a consomme l'order via le tick du planificateur");
  });
  await s.stop();
}

if (failed) { console.error("\nGATE E2E REVEIL AUTOMATISATION : FAIL"); process.exit(1); }
console.log("\nGATE E2E REVEIL AUTOMATISATION (happy + falsif + tick planificateur) : PASS");
