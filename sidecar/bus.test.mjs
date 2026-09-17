// Tests unitaires bus - cas laids (node --test sidecar/)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Bus, makeEnvelope, validateEnvelope } from "./src/bus.mjs";

function makeWs(...slugs) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "roster-bus-unit-"));
  ws_slugs.set(ws, slugs);
  return ws;
}
const ws_slugs = new Map();

/** Bus avec ses participants enregistres (modele participant, 20/07). */
function makeBus(ws, notify = () => {}) {
  const bus = new Bus(ws, notify);
  for (const slug of ws_slugs.get(ws) ?? []) {
    bus.register(slug, { kind: "agent", dir: path.join(ws, "agents", slug) });
  }
  return bus;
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
  const bus = makeBus(ws);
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
  const bus = makeBus(ws);
  const env = validEnv({ from: "a", to: "b" });
  delete env.id;
  assert.throws(() => bus.publish(env), /enveloppe invalide/);
  assert.equal(
    fs.readFileSync(path.join(ws, "agents", "b", "bus", "inbox.jsonl"), "utf8"),
    ""
  );
  fs.rmSync(ws, { recursive: true, force: true });
});

test("subscribe: participant inconnu = throw", () => {
  const ws = makeWs("a");
  const bus = makeBus(ws);
  assert.throws(() => bus.subscribe("fantome"), /participant inconnu/);
  fs.rmSync(ws, { recursive: true, force: true });
});

test("register: kind invalide = throw", () => {
  const ws = makeWs("a");
  const bus = makeBus(ws);
  assert.throws(
    () => bus.register("x", { kind: "robot", dir: path.join(ws, "x") }),
    /kind de participant inconnu/
  );
  fs.rmSync(ws, { recursive: true, force: true });
});

test("participants heterogenes: agent, connecteur et service coexistent", () => {
  const ws = makeWs("main");
  const delivered = [];
  const bus = makeBus(ws, (slug, env) => delivered.push([slug, env.type]));
  // un connecteur vit dans SON dossier, pas sous agents/
  bus.register("tg:jarvis", {
    kind: "connector",
    dir: path.join(ws, "connectors", "tg-jarvis"),
  });
  // un service interne du supervisor (futur hub d'approbation)
  bus.register("hub", { kind: "service", dir: path.join(ws, "services", "hub") });
  bus.subscribe("main");
  bus.subscribe("tg:jarvis");
  bus.subscribe("hub");

  bus.publish(
    makeEnvelope({
      from: "tg:jarvis",
      to: "main",
      type: "channel-in",
      payload: { channel: "telegram", text: "salut" },
    })
  );
  bus.publish(
    makeEnvelope({
      from: "main",
      to: "tg:jarvis",
      type: "channel-out",
      payload: { channel: "telegram", text: "reponse" },
    })
  );
  bus.publish(
    makeEnvelope({ from: "hub", to: "main", type: "info", payload: { text: "hub" } })
  );

  assert.deepEqual(delivered, [
    ["main", "channel-in"],
    ["tg:jarvis", "channel-out"],
    ["main", "info"],
  ]);
  // chaque participant ecrit dans SON dossier
  assert.ok(
    fs.existsSync(path.join(ws, "connectors", "tg-jarvis", "bus", "inbox.jsonl")),
    "le connecteur a son bus chez lui"
  );
  assert.ok(
    fs.existsSync(path.join(ws, "services", "hub", "bus", "outbox.jsonl")),
    "le service a son bus chez lui"
  );
  assert.ok(
    !fs.existsSync(path.join(ws, "agents", "tg:jarvis")),
    "plus de detour par agents/ pour un connecteur"
  );
  fs.rmSync(ws, { recursive: true, force: true });
});

test("double ack: idempotent, pas de redelivery", () => {
  const ws = makeWs("a", "b");
  const delivered = [];
  const bus = makeBus(ws, (slug, env) => delivered.push(env.id));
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
  const bus = makeBus(ws);
  const r = bus.ack("b", "id-inconnu");
  assert.equal(r.acked, true);
  fs.rmSync(ws, { recursive: true, force: true });
});

test("notify appele seulement si abonne", () => {
  const ws = makeWs("a", "b");
  const delivered = [];
  const bus = makeBus(ws, (slug, env) => delivered.push(env.id));
  bus.publish(validEnv({ from: "a", to: "b" }));
  assert.deepEqual(delivered, [], "pas de notif sans subscribe");
  const { redelivered } = bus.subscribe("b");
  assert.equal(redelivered, 1, "livre au subscribe");
  fs.rmSync(ws, { recursive: true, force: true });
});

// COLD-START PAR MESSAGE : livraison UNIQUE (pas de double). Reproduit la course
// reelle du supervisor (mesure 17/09, cold-start jarvis/gemimi injectes 2x) : dans
// onPublish (maybeDemarrerParPair -> startAgent), un destinataire ARRETE est
// ABONNE ; son bus.subscribe -> deliverPending lui redelivre l'enveloppe fraiche
// (livraison #1). Le notify de publish ne doit PAS la renvoyer (livraison #2). Le
// mock d'onPublish DOIT donc abonner comme le vrai startAgent - sinon il ne
// reproduit pas la course et reste vert sur un bug shippe (le faux-vert chasse).
test("cold-start: un onPublish qui abonne le destinataire ne livre PAS en double", () => {
  const ws = makeWs("a", "b");
  const delivered = [];
  let bus;
  bus = new Bus(
    ws,
    (slug, env) => delivered.push(env.id),
    (env) => {
      // "b" est arrete (pas encore abonne) -> le cold-start l'abonne, comme startAgent.
      if (env.to === "b" && !bus.subscribers.has("b")) bus.subscribe("b");
    }
  );
  for (const slug of ws_slugs.get(ws)) {
    bus.register(slug, { kind: "agent", dir: path.join(ws, "agents", slug) });
  }
  const env = validEnv({ from: "a", to: "b" });
  bus.publish(env);
  assert.deepEqual(
    delivered,
    [env.id],
    "livre EXACTEMENT une fois au cold-start (deliverPending), pas deux"
  );
  fs.rmSync(ws, { recursive: true, force: true });
});
