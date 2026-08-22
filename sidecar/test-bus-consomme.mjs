// ETAT "CONSOMME" PERSISTANT DU BUS (22/08), e2e sur le SUPERVISOR REEL (spawn,
// enfant consumption-child sans SDK). Le curseur avance a la FIN DU TOUR de
// l'agent (idle), plus a l'injection.
//
//   CONSOMME : l'agent recoit un message, finit son tour (idle) -> le message est
//     acke -> au reveil (stop/start) il n'est PAS re-livre.
//   CRASH mid-tour : l'agent recoit mais ne finit pas (pas d'idle) -> tue avant
//     consommation -> NON acke -> au reveil il EST re-livre (fin de la PERTE de
//     la recette). Zero perte.
//   FALSIF (levier consommation-a-l-injection) : on re-acke a l'injection -> le
//     message crashe-mid-tour est acke-mais-non-traite -> NON re-livre -> la
//     PERTE reapparait (le vecteur no-loss rougit).
//
// Usage : node test-bus-consomme.mjs

import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const CHILD = path.join(__dirname, "test/consumption-child.mjs");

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
      env: { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_CHILD_PATH: CHILD, ...this.extraEnv },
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
  async stop() { this.proc.stdin.end(); await new Promise((r) => this.proc.on("exit", r)); }
}

const mkws = (l) => fs.mkdtempSync(path.join(os.tmpdir(), `roster-cons-${l}-`));
const cursorIds = (WS, slug) => {
  const p = path.join(WS, "agents", slug, "bus", "cursor.json");
  if (!fs.existsSync(p)) return [];
  return JSON.parse(fs.readFileSync(p, "utf8")).acked_ids ?? [];
};
const journal = (WS, slug) => {
  const p = path.join(WS, `cons-${slug}.jsonl`);
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
};
const busInFor = (WS, slug, text) => journal(WS, slug).filter((e) => e.type === "bus-in" && e.text === text);
const settle = (ms) => new Promise((r) => setTimeout(r, ms));
const info = (to, text) => ({ from: "poste", to, type: "info", payload: { text } });

let failed = false;
const check = (label, fn) => {
  try { fn(); console.log(`${label}: PASS`); }
  catch (e) { failed = true; console.error(`${label}: FAIL -> ${e.message}`); }
};

async function waitBusIn(WS, slug, text, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (busInFor(WS, slug, text).length) return; await settle(100); }
  throw new Error(`timeout bus-in ${slug}:${text}`);
}

// ---------- 1. CONSOMME : idle -> acke -> pas re-livre ----------
{
  const WS = mkws("consomme");
  const s = new Sup();
  await s.start(WS);
  await s.rpc("agent.create", { slug: "a", name: "A" });
  await s.rpc("agent.start", { agent: "a" });
  const pub = await s.rpc("bus.publish", { envelope: info("a", "msg-consomme") });
  const id = pub.id;
  await waitBusIn(WS, "a", "msg-consomme");
  await s.wait((m) => m.event === "bus.consomme" && m.params.agent === "a", 8000, "consomme");

  check("CONSOMME - le message est acke a la fin du tour (curseur)", () => {
    assert.ok(cursorIds(WS, "a").includes(id), "l'id est dans acked_ids apres l'idle");
  });

  // reveil : stop puis start -> le consomme n'est PAS re-livre
  await s.rpc("agent.stop", { agent: "a" });
  await settle(400);
  await s.rpc("agent.start", { agent: "a" });
  await settle(800);
  check("CONSOMME - au reveil, le message acke n'est PAS re-livre (fin du doublon)", () => {
    assert.equal(busInFor(WS, "a", "msg-consomme").length, 1, "une seule reception, pas de re-livraison");
  });
  await s.stop();
}

// ---------- 2. CRASH mid-tour : pas d'idle -> non acke -> re-livre ----------
{
  const WS = mkws("crash");
  const s = new Sup({ ROSTER_TEST_NO_IDLE: "1" });
  await s.start(WS);
  await s.rpc("agent.create", { slug: "a", name: "A" });
  await s.rpc("agent.start", { agent: "a" });
  const pub = await s.rpc("bus.publish", { envelope: info("a", "msg-crash") });
  const id = pub.id;
  await waitBusIn(WS, "a", "msg-crash"); // recu, mais l'agent n'idle jamais

  check("CRASH - le message N'est PAS acke tant que le tour n'est pas fini", () => {
    assert.ok(!cursorIds(WS, "a").includes(id), "id absent de acked_ids (non consomme)");
  });

  // crash/reset mid-tour : on tue l'agent avant qu'il ait fini
  await s.rpc("agent.stop", { agent: "a" });
  await settle(400);
  check("CRASH - toujours non acke apres le kill (rien perdu, mais rien consomme)", () => {
    assert.ok(!cursorIds(WS, "a").includes(id), "id toujours absent de acked_ids");
  });

  // reveil : le NON-consomme EST re-livre -> fin de la PERTE de la recette
  await s.rpc("agent.start", { agent: "a" });
  await waitBusIn(WS, "a", "msg-crash").catch(() => {}); // 2e reception attendue
  await settle(400);
  check("CRASH - au reveil, le message NON consomme EST re-livre (fin de la perte)", () => {
    assert.ok(busInFor(WS, "a", "msg-crash").length >= 2, "recu une 2e fois au reveil (re-livre)");
  });
  await s.stop();
}

// ---------- 3. FALSIF : consommation-a-l-injection -> la perte reapparait ----------
{
  const WS = mkws("falsif");
  const s = new Sup({ ROSTER_TEST_NO_IDLE: "1", ROSTER_SABOTAGE: "consommation-a-l-injection" });
  await s.start(WS);
  await s.rpc("agent.create", { slug: "a", name: "A" });
  await s.rpc("agent.start", { agent: "a" });
  const pub = await s.rpc("bus.publish", { envelope: info("a", "msg-falsif") });
  const id = pub.id;
  await waitBusIn(WS, "a", "msg-falsif");
  await settle(300);

  check("FALSIF - sous le levier, le message est acke A L'INJECTION (avant tout traitement)", () => {
    assert.ok(cursorIds(WS, "a").includes(id), "acke des l'injection (ancien comportement fautif)");
  });
  // kill mid-tour puis reveil : comme il est deja acke, il N'est PAS re-livre -> PERDU
  await s.rpc("agent.stop", { agent: "a" });
  await settle(300);
  await s.rpc("agent.start", { agent: "a" });
  await settle(800);
  check("FALSIF - la PERTE reapparait : le message acke-mais-non-traite N'est PAS re-livre", () => {
    assert.equal(busInFor(WS, "a", "msg-falsif").length, 1, "une seule reception -> perdu (le vecteur no-loss rougirait ici)");
  });
  await s.stop();
}

if (failed) { console.error("\nBUS CONSOMME E2E : FAIL"); process.exit(1); }
console.log("\nBUS CONSOMME E2E (consomme / crash re-livre / falsif perte) : PASS");
