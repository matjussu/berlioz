// GATE E2E : livraison Telegram PROACTIVE du resultat d'une automatisation, sur
// le supervisor REEL (spawn, WS temp, connecteur telegram MOCKE + chat appaire).
//
//   HAPPY : auto -> agent execute -> order-done avec summary -> le supervisor
//     POUSSE le summary au chat appaire (ownerChatId), proactivement (reply_to
//     null), via le connecteur lie a l'agent. Le mock l'enregistre.
//   FALSIF automation-resultat-non-pousse : le push est saute -> rien n'arrive
//     sur Telegram (le vecteur rougit). C'est aussi le REPRO du bug d'origine.
//
// Usage : node test-automation-resultat-telegram.mjs

import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const CHILD = path.join(__dirname, "test/automation-result-child.mjs");
const MOCK = path.join(__dirname, "test/telegram-mock.mjs");
const TOKEN = "123456:TEST-TOKEN-FACTICE-ROSTER";
const CHAT = 555;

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
      env: {
        ...process.env,
        ROSTER_WORKSPACE: WS,
        ROSTER_POLL_INTERVAL_MS: "200",
        ROSTER_CHILD_PATH: CHILD,
        ROSTER_TG_TRANSPORT: MOCK,
        ROSTER_TG_MOCK_STATE: path.join(WS, "mock-state.json"),
        ...this.extraEnv,
      },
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

const mkws = (label) => fs.mkdtempSync(path.join(os.tmpdir(), `roster-autotg-${label}-`));
const mkAgent = (WS, slug) => {
  const d = path.join(WS, "agents", slug);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, "agent.json"), JSON.stringify({ slug, name: slug, description: `${slug} test`, allowed_tools: ["Read"], last_session_id: null }));
};
const mockState = (WS) => JSON.parse(fs.readFileSync(path.join(WS, "mock-state.json"), "utf8"));
const settle = (ms) => new Promise((r) => setTimeout(r, ms));
const pollSent = async (WS, pred, ms = 15_000) => {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const s = mockState(WS);
    const hit = (s.sent ?? []).find(pred);
    if (hit) return hit;
    await settle(120);
  }
  return null;
};

let failed = false;
const check = (label, fn) => {
  try { fn(); console.log(`${label}: PASS`); }
  catch (e) { failed = true; console.error(`${label}: FAIL -> ${e.message}`); }
};

const AUTO = { slug: "news", mission: "resume les news tech", agents: ["jarvis"], schedule: { type: "interval", every_minutes: 30 } };

async function prep(WS, s) {
  fs.writeFileSync(path.join(WS, "mock-state.json"), JSON.stringify({ updates: [], calls: [], sent: [], reactions: [] }) + "\n");
  mkAgent(WS, "jarvis");
  await s.start(WS);
  // un canal Telegram lie a jarvis + le chat de Matteo appaire (approver)
  await s.rpc("channel.create", { name: "jar", agent: "jarvis", token: TOKEN });
  await s.rpc("channel.start", { connector: "jar" });
  await s.rpc("channel.pairing.approve", { connector: "jar", chat_id: CHAT });
}

// ---------- 1. HAPPY : le resultat arrive proactivement sur le chat appaire ----
{
  const WS = mkws("happy");
  const s = new Sup();
  await prep(WS, s);
  await s.rpc("automation.create", AUTO);
  await s.rpc("automation.run", { slug: "news", manuel: true });
  // jarvis (arrete) est reveille, recoit l'order, emet order-done avec summary ;
  // le supervisor doit POUSSER ce summary au chat appaire.
  const envoye = await pollSent(WS, (m) => Number(m.chat_id) === CHAT && /RESUME NEWS TECH/.test(String(m.text)), 15_000);
  check("GATE - le resultat de l'auto arrive PROACTIVEMENT sur le chat appaire", () => {
    assert.ok(envoye, "un sendMessage porte le summary vers le chat appaire (ownerChatId)");
  });
  await s.stop();
}

// ---------- 2. FALSIF automation-resultat-non-pousse : rien n'arrive ----------
{
  const WS = mkws("falsif");
  const s = new Sup({ ROSTER_SABOTAGE: "automation-resultat-non-pousse" });
  await prep(WS, s);
  await s.rpc("automation.create", AUTO);
  await s.rpc("automation.run", { slug: "news", manuel: true });
  await settle(4000); // laisser le temps a un push eventuel
  check("FALSIF - sous le levier, AUCUN resultat ne part vers Telegram", () => {
    const s2 = mockState(WS);
    const pousses = (s2.sent ?? []).filter((m) => /RESUME NEWS TECH/.test(String(m.text)));
    assert.equal(pousses.length, 0, "le summary n'est PAS pousse (le vecteur rougit sans le fix)");
  });
  await s.stop();
}

if (failed) { console.error("\nGATE E2E RESULTAT TELEGRAM PROACTIF : FAIL"); process.exit(1); }
console.log("\nGATE E2E RESULTAT TELEGRAM PROACTIF (happy + falsif) : PASS");
