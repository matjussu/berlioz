// COLD-START PAR MESSAGE (option i) + fix routage collision de slug, e2e sur le
// SUPERVISOR REEL (spawn, enfants cold-start-child sans SDK).
//
//   ROUTAGE : un slug a la fois destinataire-suivi ET agent heberge (agents/<slug>/)
//     route vers agents/, pas services/ (garde skip-if-agent-dir). Falsif :
//     collision-service-ecrase-agent -> reroute vers services/.
//   COLD-START pair : A (arete->claudette) publie -> claudette ARRETEE demarre a
//     froid + consomme. Falsif : pas d'arete -> refuse, cible pas demarree ;
//     demarrage-par-pair-inerte -> pas de demarrage.
//   COLD-START channel-in : un message Telegram vers un agent arrete le demarre
//     (auth = binding connecteur->agent).
//   REGRESSION : un SUSPENDU se REVEILLE (resume), pas un cold-start.
//
// Usage : node test-cold-start.mjs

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
const MOCK = path.join(__dirname, "test/telegram-mock.mjs");
const TOKEN = "123456:TEST-TOKEN-FACTICE-ROSTER";
const CHAT = 111;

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
      env: { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_POLL_INTERVAL_MS: "200", ...this.extraEnv },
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
    return this.wait((m) => m.event === "supervisor.ready", 10_000, "ready");
  }
  rpc(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }
  wait(pred, ms = 10_000, label = "") {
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
  seen(pred) { return this.events.some(pred); }
  async stop() { this.proc.stdin.end(); await new Promise((r) => this.proc.on("exit", r)); }
}

const mkws = (label) => fs.mkdtempSync(path.join(os.tmpdir(), `roster-cs-${label}-`));
const mkAgent = (WS, slug) => {
  const d = path.join(WS, "agents", slug);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, "agent.json"), JSON.stringify({ slug, name: slug, description: `${slug} test`, allowed_tools: ["Read"], last_session_id: null }));
};
const edge = (WS, a, b) => fs.writeFileSync(path.join(WS, "graphe.json"), JSON.stringify({ aretes: [[a, b].sort()] }) + "\n");
const journal = (WS, slug) => {
  const p = path.join(WS, `cs-${slug}.jsonl`);
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
};
const inboxLen = (WS, area, slug) => {
  const p = path.join(WS, area, slug, "bus", "inbox.jsonl");
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8").split("\n").filter(Boolean).length : 0;
};
const settle = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = false;
const check = (label, fn) => {
  try { fn(); console.log(`${label}: PASS`); }
  catch (e) { failed = true; console.error(`${label}: FAIL -> ${e.message}`); }
};

// ---------- 1. ROUTAGE + COLD-START PAIR (happy) ----------
{
  const WS = mkws("pair");
  mkAgent(WS, "alice");
  mkAgent(WS, "claudette"); // claudette est AUSSI un DESTINATAIRE_SUIVI (constante) -> teste la collision
  edge(WS, "alice", "claudette");
  const s = new Sup({ ROSTER_CHILD_PATH: CHILD, ROSTER_TEST_SENDER: "alice", ROSTER_TEST_PEER_TO: "claudette" });
  await s.start(WS);
  await s.rpc("agent.start", { agent: "alice" }); // claudette PAS demarree
  const dem = await s.wait((m) => m.event === "agent.demarre-par-pair" && m.params.agent === "claudette", 12_000, "cold-start claudette");
  const cj = await (async () => {
    for (let i = 0; i < 120; i++) { const j = journal(WS, "claudette"); if (j.some((e) => e.type === "bus-in")) return j; await settle(100); }
    throw new Error("claudette n'a pas consomme");
  })();

  check("COLD-START pair - claudette ARRETEE demarre par alice (agent.demarre-par-pair)", () => {
    assert.equal(dem.params.par, "alice");
  });
  check("ROUTAGE fix - le message est dans agents/claudette, PAS services/claudette", () => {
    assert.ok(inboxLen(WS, "agents", "claudette") >= 1, "agents/claudette/inbox porte le message");
    assert.equal(inboxLen(WS, "services", "claudette"), 0, "services/claudette ne recoit rien");
  });
  check("COLD-START pair - claudette a CONSOMME le message d'alice", () => {
    const busin = cj.find((e) => e.type === "bus-in" && e.from === "alice");
    assert.ok(busin, "bus-in d'alice recu");
    assert.equal(busin.text, "reveille-toi");
  });
  // FAUX-VERT ferme (17/09). Le check "a CONSOMME" ci-dessus ne teste que la
  // PRESENCE d'un bus-in, jamais son UNICITE : c'est exactement ce qui laissait
  // passer le double du cold-start (onPublish abonne l'agent -> deliverPending
  // livre #1, puis le notify de publish renvoyait #2). On attend une eventuelle
  // 2e livraison (fin de tour -> flushPending) PUIS on exige une injection UNIQUE.
  // Sous le levier cold-start-double-livraison, deux bus-in -> ce check rougit.
  await settle(1500);
  check("COLD-START pair - le message d'alice est injecte EXACTEMENT une fois (anti-double)", () => {
    const n = journal(WS, "claudette").filter(
      (e) => e.type === "bus-in" && e.from === "alice" && e.text === "reveille-toi"
    ).length;
    assert.equal(n, 1, `attendu 1 injection du message d'alice, recu ${n}`);
  });
  await s.stop();
}

// ---------- 2. FALSIF no-edge : deny-by-default ----------
{
  const WS = mkws("noedge");
  mkAgent(WS, "alice");
  mkAgent(WS, "bob");
  // pas de graphe.json -> aucune arete
  const s = new Sup({ ROSTER_CHILD_PATH: CHILD, ROSTER_TEST_SENDER: "alice", ROSTER_TEST_PEER_TO: "bob" });
  await s.start(WS);
  await s.rpc("agent.start", { agent: "alice" });
  // le refus est loggue cote securite ; on l'attend, puis on verifie que bob n'a pas demarre
  await s.wait((m) => m.event === "security.hors-graphe" && m.params.to === "bob", 10_000, "refus hors-graphe");
  await settle(1500);
  check("FALSIF no-edge - forward refuse (security.hors-graphe)", () => {
    assert.ok(s.seen((m) => m.event === "security.hors-graphe" && m.params.to === "bob"));
  });
  check("FALSIF no-edge - bob NE demarre PAS (deny-by-default)", () => {
    assert.ok(!s.seen((m) => m.event === "agent.demarre-par-pair" && m.params.agent === "bob"), "aucun cold-start de bob");
    assert.equal(journal(WS, "bob").length, 0, "bob n'a jamais tourne");
  });
  await s.stop();
}

// ---------- 3. FALSIF demarrage-par-pair-inerte ----------
{
  const WS = mkws("inerte");
  mkAgent(WS, "alice");
  mkAgent(WS, "claudette");
  edge(WS, "alice", "claudette");
  const s = new Sup({ ROSTER_CHILD_PATH: CHILD, ROSTER_TEST_SENDER: "alice", ROSTER_TEST_PEER_TO: "claudette", ROSTER_SABOTAGE: "demarrage-par-pair-inerte" });
  await s.start(WS);
  await s.rpc("agent.start", { agent: "alice" });
  await settle(2500);
  check("FALSIF inerte - claudette NE demarre PAS sous le levier", () => {
    assert.ok(!s.seen((m) => m.event === "agent.demarre-par-pair"), "aucun cold-start");
    assert.equal(journal(WS, "claudette").length, 0, "claudette n'a pas tourne");
  });
  check("FALSIF inerte - MAIS le message est persiste (zero perte)", () => {
    assert.ok(inboxLen(WS, "agents", "claudette") >= 1, "message en inbox, redelivrable");
  });
  await s.stop();
}

// ---------- 4. COLD-START CHANNEL-IN (Telegram -> agent arrete) ----------
{
  const WS = mkws("chan");
  mkAgent(WS, "claudette");
  fs.writeFileSync(path.join(WS, "mock-state.json"), JSON.stringify({ updates: [], calls: [], sent: [], reactions: [] }) + "\n");
  const s = new Sup({ ROSTER_CHILD_PATH: CHILD, ROSTER_TG_TRANSPORT: MOCK, ROSTER_TG_MOCK_STATE: path.join(WS, "mock-state.json") });
  await s.start(WS);
  await s.rpc("channel.create", { name: "cl", agent: "claudette", token: TOKEN });
  await s.rpc("channel.start", { connector: "cl" });
  await s.rpc("channel.pairing.approve", { connector: "cl", chat_id: CHAT });
  // claudette PAS demarree ; un message Telegram arrive
  fs.writeFileSync(path.join(WS, "mock-state.json"), JSON.stringify({
    updates: [{ update_id: 10, message: { message_id: 700, date: 1_770_000_000, chat: { id: CHAT, type: "private" }, from: { id: CHAT, first_name: "Matteo" }, text: "salut agent arrete" } }],
    calls: [], sent: [], reactions: [],
  }) + "\n");
  const dem = await s.wait((m) => m.event === "agent.demarre-par-pair" && m.params.agent === "claudette", 12_000, "cold-start channel-in");
  const cj = await (async () => {
    for (let i = 0; i < 120; i++) { const j = journal(WS, "claudette"); if (j.some((e) => e.type === "bus-in")) return j; await settle(100); }
    throw new Error("claudette n'a pas consomme le channel-in");
  })();
  check("COLD-START channel-in - un message Telegram demarre l'agent arrete (par le connecteur)", () => {
    assert.match(String(dem.params.par), /^tg:/, "demarre par le connecteur (binding), pas un agent");
  });
  check("COLD-START channel-in - l'agent consomme le channel-in", () => {
    assert.ok(cj.some((e) => e.type === "bus-in" && e.etype === "channel-in"), "channel-in consomme");
  });
  await s.stop();
}

// ---------- 5. REGRESSION : un SUSPENDU se REVEILLE (resume), pas un cold-start ----------
{
  const WS = mkws("reveil");
  mkAgent(WS, "alice");
  mkAgent(WS, "claudette");
  edge(WS, "alice", "claudette");
  const s = new Sup({ ROSTER_CHILD_PATH: CHILD });
  await s.start(WS);
  await s.rpc("agent.start", { agent: "claudette" });
  await s.wait((m) => m.event === "agent.status" && m.params.slug === "claudette" && m.params.status === "idle", 8000, "claudette idle");
  await s.rpc("agent.suspend", { agent: "claudette" });
  await settle(600);
  await s.rpc("agent.start", { agent: "alice" });
  // alice n'envoie rien (pas de SENDER) ; on publie via le poste ? Non : on start un 2e sender.
  // Ici, on declenche le message par une RPC de dispatch d'alice serait lourd ; on
  // verifie plutot le chemin reveil directement : republier a claudette via un pair.
  // Simplest : demarrer alice AVEC sender.
  await s.stop();
  // (re-run court avec sender pour reveiller)
  const s2 = new Sup({ ROSTER_CHILD_PATH: CHILD, ROSTER_TEST_SENDER: "alice", ROSTER_TEST_PEER_TO: "claudette" });
  await s2.start(WS);
  await s2.rpc("agent.start", { agent: "alice" });
  const ev = await s2.wait((m) => (m.event === "agent.reveille" || m.event === "agent.demarre-par-pair") && m.params.agent === "claudette", 12_000, "reveil claudette");
  check("REGRESSION - un SUSPENDU se REVEILLE (agent.reveille), pas un cold-start", () => {
    assert.equal(ev.event, "agent.reveille", `attendu reveille, recu ${ev.event}`);
  });
  await s2.stop();
}

// ---------- 6. FALSIF ROUTAGE : collision-service-ecrase-agent -> reroute vers services/ ----------
{
  const WS = mkws("routfalsif");
  mkAgent(WS, "alice");
  mkAgent(WS, "claudette");
  edge(WS, "alice", "claudette");
  const s = new Sup({ ROSTER_CHILD_PATH: CHILD, ROSTER_TEST_SENDER: "alice", ROSTER_TEST_PEER_TO: "claudette", ROSTER_SABOTAGE: "collision-service-ecrase-agent" });
  await s.start(WS);
  await s.rpc("agent.start", { agent: "alice" });
  await settle(2500);
  check("FALSIF routage - sous le levier, le message reroute vers services/claudette", () => {
    // le service ecrase l'agent -> busDir=services/, message la-bas, agents/ vide
    assert.ok(inboxLen(WS, "services", "claudette") >= 1, "services/claudette recoit (routage casse)");
    assert.equal(inboxLen(WS, "agents", "claudette"), 0, "agents/claudette vide sous le levier");
  });
  await s.stop();
}

if (failed) { console.error("\nCOLD-START E2E : FAIL"); process.exit(1); }
console.log("\nCOLD-START E2E (routage + pair + channel-in + falsif + regression reveil) : PASS");
