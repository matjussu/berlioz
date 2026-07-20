// Tests unitaires bus - cas laids (node --test sidecar/)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Bus, makeEnvelope, validateEnvelope } from "./src/bus.mjs";

function makeWs(...slugs) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "roster-bus-unit-"));
  for (const slug of slugs) {
    const dir = path.join(ws, "agents", slug, "bus");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "inbox.jsonl"), "");
    fs.writeFileSync(path.join(dir, "outbox.jsonl"), "");
  }
  return ws;
}

const validEnv = (over = {}) =>
  makeEnvelope({ from: "a", to: "b", type: "info", payload: { text: "x" }, ...over });

test("validateEnvelope: enveloppe valide", () => {
  assert.equal(validateEnvelope(validEnv()), null);
});

test("validateEnvelope: champ manquant", () => {
  const env = validEnv();
  delete env.ts;
  assert.match(validateEnvelope(env), /champ manquant: ts/);
});

test("validateEnvelope: champ hors enveloppe", () => {
  const env = { ...validEnv(), extra: 1 };
  assert.match(validateEnvelope(env), /hors enveloppe interdit: extra/);
});

test("validateEnvelope: type inconnu", () => {
  const env = validEnv();
  env.type = "gossip";
  assert.match(validateEnvelope(env), /type inconnu/);
});

test("validateEnvelope: order broadcast interdit", () => {
  const env = validEnv();
  env.type = "order";
  env.to = "*";
  assert.match(validateEnvelope(env), /interdit pour order/);
});

test("validateEnvelope: payload non-objet", () => {
  const env = validEnv();
  env.payload = "texte";
  assert.match(validateEnvelope(env), /payload doit etre un objet/);
});

test("validateEnvelope: non-objet", () => {
  assert.match(validateEnvelope(null), /non-objet/);
});

test("publish: destinataire inconnu = throw, zero ecriture", () => {
  const ws = makeWs("a");
  const bus = new Bus(ws, () => {});
  assert.throws(
    () => bus.publish(validEnv({ to: "fantome" })),
    /destinataire inconnu/
  );
  assert.equal(
    fs.readFileSync(path.join(ws, "agents", "a", "bus", "outbox.jsonl"), "utf8"),
    "",
    "outbox emetteur intacte"
  );
  fs.rmSync(ws, { recursive: true, force: true });
});

test("publish: enveloppe malformee = throw avant toute ecriture", () => {
  const ws = makeWs("a", "b");
  const bus = new Bus(ws, () => {});
  const env = validEnv({ from: "a", to: "b" });
  delete env.id;
  assert.throws(() => bus.publish(env), /enveloppe invalide/);
  assert.equal(
    fs.readFileSync(path.join(ws, "agents", "b", "bus", "inbox.jsonl"), "utf8"),
    ""
  );
  fs.rmSync(ws, { recursive: true, force: true });
});

test("subscribe: agent inconnu = throw", () => {
  const ws = makeWs("a");
  const bus = new Bus(ws, () => {});
  assert.throws(() => bus.subscribe("fantome"), /agent inconnu/);
  fs.rmSync(ws, { recursive: true, force: true });
});

test("double ack: idempotent, pas de redelivery", () => {
  const ws = makeWs("a", "b");
  const delivered = [];
  const bus = new Bus(ws, (slug, env) => delivered.push(env.id));
  bus.subscribe("b");
  const env = validEnv({ from: "a", to: "b" });
  bus.publish(env);
  assert.deepEqual(delivered, [env.id]);
  const first = bus.ack("b", env.id);
  const second = bus.ack("b", env.id);
  assert.equal(first.count, second.count, "double ack ne gonfle pas le curseur");
  bus.unsubscribe("b");
  bus.subscribe("b");
  assert.deepEqual(delivered, [env.id], "message acke jamais redelivre");
  fs.rmSync(ws, { recursive: true, force: true });
});

test("ack d'un id jamais recu: inoffensif", () => {
  const ws = makeWs("b");
  const bus = new Bus(ws, () => {});
  const r = bus.ack("b", "id-inconnu");
  assert.equal(r.acked, true);
  fs.rmSync(ws, { recursive: true, force: true });
});

test("notify appele seulement si abonne", () => {
  const ws = makeWs("a", "b");
  const delivered = [];
  const bus = new Bus(ws, (slug, env) => delivered.push(env.id));
  bus.publish(validEnv({ from: "a", to: "b" }));
  assert.deepEqual(delivered, [], "pas de notif sans subscribe");
  const { redelivered } = bus.subscribe("b");
  assert.equal(redelivered, 1, "livre au subscribe");
  fs.rmSync(ws, { recursive: true, force: true });
});
