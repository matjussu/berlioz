// Vecteurs de test CONTRACT v0 (V1-V4) contre le supervisor reel.
// Le harnais joue les DEUX cotes (emetteur main, consommateur dev).
// Usage : node test-bus.mjs   (exit 0 = tout passe)

import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-bus-test-"));

class Harness {
  constructor() {
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, ROSTER_WORKSPACE: WS },
    });
    this.send = makeWriter(this.proc.stdin);
    readJsonLines(this.proc.stdout, (msg) => {
      if (typeof msg.id === "number") {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.ok) p.resolve(msg.result);
        else p.reject(new Error(msg.error.message));
      } else if (msg.event) {
        this.events.push(msg);
        for (const w of [...this.waiters]) {
          if (w.pred(msg)) {
            this.waiters.splice(this.waiters.indexOf(w), 1);
            clearTimeout(w.timer);
            w.resolve(msg);
          }
        }
      }
    });
    return this.waitEvent((m) => m.event === "supervisor.ready", 5000);
  }
  rpc(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }
  waitEvent(pred, ms = 5000) {
    const hit = this.events.find(pred);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("timeout waitEvent")),
        ms
      );
      this.waiters.push({ pred, resolve, timer });
    });
  }
  async stop() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.on("exit", r));
  }
}

const inboxPath = (slug) => path.join(WS, "agents", slug, "bus", "inbox.jsonl");
const inboxIds = (slug) =>
  fs
    .readFileSync(inboxPath(slug), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l).id);

const deliveriesOf = (h, slug, id) =>
  h.events.filter(
    (m) =>
      m.event === "bus.message" &&
      m.params.agent === slug &&
      m.params.envelope.id === id
  );

const V1_ID = "11111111-1111-4111-8111-111111111111";
const V1_ORDER_ID = "2026-07-20-0800-dev-hello-poc";

let h = new Harness();
await h.start();
// PREREQUIS EXPLICITE : l'espace neuf est VIDE (plus d'agent cree
// d'office au demarrage). Ce test declare donc l'agent dont il depend.
await h.rpc("agent.create", { slug: "main", name: "Main" });
await h.rpc("agent.create", { slug: "dev", name: "Dev" });
await h.rpc("bus.subscribe", { agent: "dev" });
await h.rpc("bus.subscribe", { agent: "main" });

// ---------- V1 round-trip ----------
{
  await h.rpc("bus.publish", {
    envelope: {
      id: V1_ID,
      from: "main",
      to: "dev",
      type: "order",
      payload: {
        order_id: V1_ORDER_ID,
        title: "hello poc",
        context: "vecteur V1",
        deliverables: ["repondre ack puis done"],
        constraints: [],
        priority: "normal",
        deadline: null,
      },
    },
  });
  const delivery = await h.waitEvent(
    (m) => m.event === "bus.message" && m.params.envelope.id === V1_ID
  );
  // persist-then-notify : au moment de la notif, l'inbox contient DEJA l'ordre
  assert.ok(inboxIds("dev").includes(V1_ID), "V1: inbox dev doit contenir l'ordre");
  assert.equal(delivery.params.agent, "dev");

  // cote dev : ack puis done, reply_to = id de l'ordre
  const ackId = (
    await h.rpc("bus.publish", {
      envelope: {
        from: "dev",
        to: "main",
        type: "order-ack",
        reply_to: V1_ID,
        payload: { order_id: V1_ORDER_ID },
      },
    })
  ).id;
  const doneId = (
    await h.rpc("bus.publish", {
      envelope: {
        from: "dev",
        to: "main",
        type: "order-done",
        reply_to: V1_ID,
        payload: { order_id: V1_ORDER_ID, summary: "hello fait", artifacts: [] },
      },
    })
  ).id;
  await h.waitEvent(
    (m) => m.event === "bus.message" && m.params.envelope.id === doneId
  );
  const mainIds = inboxIds("main");
  assert.ok(mainIds.includes(ackId) && mainIds.includes(doneId), "V1: ack+done dans inbox main");
  const ackEnv = h.events.find(
    (m) => m.event === "bus.message" && m.params.envelope.id === ackId
  ).params.envelope;
  assert.equal(ackEnv.reply_to, V1_ID, "V1: reply_to de l'ack = id de l'ordre");
  // consommation propre
  await h.rpc("bus.ack", { agent: "dev", id: V1_ID });
  await h.rpc("bus.ack", { agent: "main", id: ackId });
  await h.rpc("bus.ack", { agent: "main", id: doneId });
  console.log("V1 round-trip: PASS");
}

// ---------- V2 redelivery post-restart ----------
{
  const { id: v2Id } = await h.rpc("bus.publish", {
    envelope: {
      from: "main",
      to: "dev",
      type: "order",
      payload: {
        order_id: "2026-07-20-0801-dev-redelivery-poc",
        title: "redelivery",
        context: "vecteur V2",
        deliverables: [],
        constraints: [],
        priority: "normal",
        deadline: null,
      },
    },
  });
  await h.waitEvent(
    (m) => m.event === "bus.message" && m.params.envelope.id === v2Id
  );
  assert.equal(deliveriesOf(h, "dev", v2Id).length, 1, "V2: 1re livraison");
  // "tuer dev avant ack transport" : pas de bus.ack, on tue le SUPERVISOR
  await h.stop();
  h = new Harness();
  await h.start();
  const sub = await h.rpc("bus.subscribe", { agent: "dev" });
  assert.equal(sub.redelivered, 1, "V2: exactement 1 message redelivre");
  const redelivery = await h.waitEvent(
    (m) => m.event === "bus.message" && m.params.envelope.id === v2Id
  );
  assert.equal(redelivery.params.envelope.payload.order_id, "2026-07-20-0801-dev-redelivery-poc");
  assert.equal(deliveriesOf(h, "dev", v2Id).length, 1, "V2: redelivre 1 fois (dedup sur id cote consommateur)");
  // V1 deja acke : ne doit PAS etre redelivre
  assert.equal(deliveriesOf(h, "dev", V1_ID).length, 0, "V2: les messages ackes ne reviennent pas");
  await h.rpc("bus.ack", { agent: "dev", id: v2Id });
  await h.rpc("bus.subscribe", { agent: "main" });
  console.log("V2 redelivery: PASS");
}

// ---------- V3 rejet to:"*" ----------
{
  const sizesBefore = ["main", "dev"].map((s) => fs.statSync(inboxPath(s)).size);
  let error = null;
  try {
    await h.rpc("bus.publish", {
      envelope: {
        from: "main",
        to: "*",
        type: "order",
        payload: { order_id: "x", title: "broadcast interdit" },
      },
    });
  } catch (e) {
    error = e;
  }
  assert.ok(error, "V3: le publish doit echouer");
  assert.match(error.message, /interdit/, "V3: erreur explicite");
  const sizesAfter = ["main", "dev"].map((s) => fs.statSync(inboxPath(s)).size);
  assert.deepEqual(sizesAfter, sizesBefore, "V3: aucune ecriture inbox");
  assert.ok(!fs.existsSync(path.join(WS, "agents", "*")), "V3: pas de dossier *");
  console.log("V3 rejet broadcast: PASS");
}

// ---------- V4 ping/pong ----------
{
  const t0 = Date.now();
  const { id: pingId } = await h.rpc("bus.publish", {
    envelope: { from: "main", to: "dev", type: "ping", payload: {} },
  });
  await h.waitEvent(
    (m) =>
      m.event === "bus.message" &&
      m.params.agent === "dev" &&
      m.params.envelope.id === pingId
  );
  // cote dev : pong immediat, reply_to = id du ping
  await h.rpc("bus.publish", {
    envelope: { from: "dev", to: "main", type: "pong", reply_to: pingId, payload: {} },
  });
  const pong = await h.waitEvent(
    (m) =>
      m.event === "bus.message" &&
      m.params.agent === "main" &&
      m.params.envelope.type === "pong" &&
      m.params.envelope.reply_to === pingId,
    30_000
  );
  const elapsed = Date.now() - t0;
  assert.ok(elapsed < 30_000, "V4: pong sous 30s");
  assert.equal(pong.params.envelope.reply_to, pingId);
  console.log(`V4 ping/pong: PASS (${elapsed} ms)`);
}

await h.stop();
fs.rmSync(WS, { recursive: true, force: true });
console.log("CONTRACT v0 : 4/4 vecteurs PASS");
