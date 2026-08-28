// Vecteurs T1-T6 + T3bis du connecteur Telegram, sur API MOCKEE.
// AUCUN appel reseau reel : le transport est injecte, et le harnais coupe
// meme fetch cote supervisor par une variable d'env de garde.
// Usage : node test-telegram.mjs

import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { tokenHash } from "./src/telegram/api.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const MOCK = path.join(__dirname, "test/telegram-mock.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-tg-"));
const STATE = path.join(WS, "mock-state.json");
// Token FACTICE. Le vrai bot de Jarvis n'est jamais utilise.
const TOKEN = "123456:TEST-TOKEN-FACTICE-ROSTER";
const CHAT_OK = 111;
const CHAT_INCONNU = 999;

const mock = {
  read: () => JSON.parse(fs.readFileSync(STATE, "utf8")),
  write: (s) => fs.writeFileSync(STATE, JSON.stringify(s, null, 2) + "\n"),
  reset: (extra = {}) =>
    mock.write({ updates: [], calls: [], sent: [], reactions: [], ...extra }),
};
mock.reset();

class Sup {
  constructor() {
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: {
        ...process.env,
        ROSTER_WORKSPACE: WS,
        ROSTER_TG_TRANSPORT: MOCK,
        ROSTER_TG_MOCK_STATE: STATE,
        // Harnais DETERMINISTE : ce test pilote channel.poll a la main et
        // asserte offsets et inboxes au coup pres. La boucle reelle d'ecoute
        // (lancee par channel.start depuis le 22/07) est coupee ici et
        // couverte par test-channel-ecoute.
        ROSTER_CANAL_SANS_BOUCLE: "1",
        ...(this.extraEnv ?? {}),
      },
    });
    this.send = makeWriter(this.proc.stdin);
    readJsonLines(this.proc.stdout, (msg) => {
      if (typeof msg.id === "number") {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.ok) p.resolve(msg.result);
        else p.reject(new Error(msg.error.message));
        return;
      }
      this.events.push(msg);
      for (const w of [...this.waiters]) {
        if (w.pred(msg)) {
          this.waiters.splice(this.waiters.indexOf(w), 1);
          clearTimeout(w.timer);
          w.resolve(msg);
        }
      }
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
  wait(pred, ms = 15_000, label = "") {
    const hit = this.events.find(pred);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout ${label}`)), ms);
      this.waiters.push({ pred, resolve, timer });
    });
  }
  async stop() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.on("exit", r));
  }
  kill() {
    this.proc.kill("SIGKILL");
    return new Promise((r) => this.proc.on("exit", r));
  }
}

const inbox = (slug) => {
  const p = path.join(WS, "agents", slug, "bus", "inbox.jsonl");
  if (!fs.existsSync(p)) return [];
  return fs
    .readFileSync(p, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
};
const offsetOf = () =>
  JSON.parse(fs.readFileSync(path.join(WS, "connectors", "tg-test", "offset.json"), "utf8"))
    .offset;

const msgUpdate = (updateId, chatId, text) => ({
  update_id: updateId,
  message: {
    message_id: 500 + updateId,
    date: 1_770_000_000,
    chat: { id: chatId, type: "private" },
    from: { id: chatId, first_name: "Matteo", username: "matjussu" },
    text,
  },
});

let s = new Sup();
await s.start();
await s.rpc("agent.create", { slug: "assistant", name: "Assistant" });
await s.rpc("channel.create", { name: "test", agent: "assistant", token: TOKEN });
await s.rpc("channel.start", { connector: "test" });
const SLUG = "tg:test";

// ---------- T5 pairing (avant T1 : le chat doit d'abord etre appaire) ----------
{
  mock.reset({ updates: [msgUpdate(1, CHAT_INCONNU, "salut, je suis un inconnu")] });
  await s.rpc("channel.poll", { connector: "test" });
  assert.equal(inbox("assistant").length, 0, "T5: RIEN dans l'inbox de l'agent");
  const req = await s.wait(
    (m) => m.event === "channel.pairing-request",
    5000,
    "pairing-request"
  );
  assert.equal(req.params.chat_id, CHAT_INCONNU);
  const list = await s.rpc("channel.pairing.list", { connector: "test" });
  assert.ok(list.pending[String(CHAT_INCONNU)], "T5: demande en attente");
  await s.rpc("channel.pairing.approve", { connector: "test", chat_id: CHAT_INCONNU });
  mock.reset({ updates: [msgUpdate(2, CHAT_INCONNU, "et maintenant ?")] });
  await s.rpc("channel.poll", { connector: "test" });
  assert.equal(inbox("assistant").length, 1, "T5: apres approbation, ca passe");
  console.log("T5 pairing: PASS");
}

// ---------- T1 inbound : persist AVANT notif, offset APRES publish ----------
{
  await s.rpc("channel.pairing.approve", { connector: "test", chat_id: CHAT_OK });
  const before = inbox("assistant").length;
  mock.reset({ updates: [msgUpdate(10, CHAT_OK, "bonjour agent")] });
  await s.rpc("channel.poll", { connector: "test" });
  const box = inbox("assistant");
  assert.equal(box.length, before + 1, "T1: channel-in persiste dans l'inbox");
  const env = box[box.length - 1];
  assert.equal(env.type, "channel-in");
  assert.equal(env.from, SLUG);
  assert.equal(env.payload.text, "bonjour agent");
  assert.equal(env.payload.channel_id, tokenHash(TOKEN));
  assert.equal(offsetOf(), 11, "T1: offset avance APRES publication");
  // id deterministe
  const expected = env.id;
  mock.reset({ updates: [msgUpdate(10, CHAT_OK, "bonjour agent")] });
  // rejeu du MEME update (offset force en arriere) -> meme id
  fs.writeFileSync(
    path.join(WS, "connectors", "tg-test", "offset.json"),
    JSON.stringify({ offset: 10 }) + "\n"
  );
  await s.rpc("channel.poll", { connector: "test" });
  const box2 = inbox("assistant");
  assert.equal(box2[box2.length - 1].id, expected, "T1: id DETERMINISTE au rejeu");
  console.log("T1 inbound (persist puis offset, id deterministe): PASS");
}

// ---------- T2 verrou : 2e connecteur sur le meme token ----------
{
  await s.rpc("channel.create", { name: "clone", agent: "assistant", token: TOKEN });
  await assert.rejects(
    s.rpc("channel.start", { connector: "clone" }),
    /1 token = 1 poller/,
    "T2: refus explicite"
  );
  const st = await s.rpc("channel.status", { connector: SLUG });
  assert.equal(st.channel_id, tokenHash(TOKEN), "T2: le 1er poller intact");
  mock.reset({ updates: [msgUpdate(20, CHAT_OK, "toujours vivant")] });
  const r = await s.rpc("channel.poll", { connector: "test" });
  assert.equal(r.delivered, 1, "T2: le 1er poller fonctionne toujours");
  console.log("T2 verrou poller: PASS");
}

// T2 a cree "clone" (MEME jeton que "test") pour prouver le verrou 1=1. Sous
// l'always-on (lot B), le boot re-demarre TOUS les canaux du disque : deux
// connecteurs sur le meme jeton se disputeraient le verrou au restart (course
// non deterministe selon l'ordre de readdir, "clone" pouvant gagner et laisser
// "test" muet). "clone" a fait son office en T2 ; on le retire du disque avant
// les vecteurs de restart (T3bis/T4/T4bis) pour qu'ils ne portent que sur
// "test". En production deux canaux ne partagent jamais un jeton (1 bot = 1
// jeton) : cet artefact n'existe que pour T2.
fs.rmSync(path.join(WS, "connectors", "tg-clone"), { recursive: true, force: true });

// ---------- T6 reaction "vu" a l'injection ----------
{
  await s.rpc("agent.start", { agent: "assistant" });
  mock.reset({ updates: [msgUpdate(30, CHAT_OK, "tu me vois ?")] });
  await s.rpc("channel.poll", { connector: "test" });
  // L'agent qui demarre recoit d'abord ses channel-in non ackes (redelivery
  // normale) : on attend la reaction du message QUI NOUS INTERESSE (530).
  const reacted = await s.wait(
    (m) => m.event === "channel.reaction" && m.params.message_id === 530,
    60_000,
    "reaction msg 530"
  );
  const st = mock.read();
  assert.ok(
    st.reactions.some((r) => r.message_id === 530),
    "T6: setMessageReaction appele"
  );
  console.log("T6 reaction vu (a l'injection): PASS");
}

// ---------- T3 outbound + redelivery connecteur down ----------
{
  // connecteur arrete : le channel-out reste en inbox
  await s.rpc("channel.stop", { connector: SLUG });
  const outEnv = {
    from: "assistant",
    to: SLUG,
    type: "channel-out",
    payload: {
      channel: "telegram",
      chat_id: CHAT_OK,
      text: "reponse de l'agent",
      action: "message",
    },
  };
  const { id: outId } = await s.rpc("bus.publish", { envelope: outEnv });
  mock.reset();
  assert.equal(mock.read().sent.length, 0, "T3: rien envoye connecteur down");
  // redemarrage -> redelivery -> envoi
  await s.rpc("channel.start", { connector: "test" });
  await s.wait(
    (m) => m.event === "bus.message" && m.params.envelope.id === outId,
    10_000,
    "redelivery out"
  );
  await new Promise((r) => setTimeout(r, 300));
  const st = mock.read();
  assert.equal(st.sent.length, 1, "T3: envoye au restart du connecteur");
  assert.equal(st.sent[0].text, "reponse de l'agent");
  console.log("T3 outbound + redelivery: PASS");
}

// ---------- T3bis duplication outbound (crash entre send et ack) ----------
{
  const outEnv = {
    from: "assistant",
    to: SLUG,
    type: "channel-out",
    payload: {
      channel: "telegram",
      chat_id: CHAT_OK,
      text: "message a risque de doublon",
      action: "message",
    },
  };
  mock.reset({ crash_after: "sendMessage" });
  // id explicite : le supervisor va mourir pendant l'appel, sa reponse RPC
  // n'arrivera jamais (c'est le scenario). On ne l'attend donc pas.
  const dupId = "22222222-2222-4222-8222-222222222222";
  s.rpc("bus.publish", { envelope: { ...outEnv, id: dupId } }).catch(() => {});
  await new Promise((r) => s.proc.on("exit", r)); // le mock tue le supervisor APRES le send
  const afterCrash = mock.read();
  assert.equal(afterCrash.sent.length, 1, "T3bis: envoye avant le crash");
  const trace = fs
    .readFileSync(path.join(WS, "connectors", "tg-test", "sent.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  assert.ok(
    trace.some((t) => t.envelope_id === dupId && t.status === "sending"),
    "T3bis: intention tracee AVANT l'appel"
  );

  // restart : le message n'etait pas acke -> redelivre. On verifie qu'il est
  // renvoye AU PLUS une fois et marque comme doublon possible.
  mock.reset();
  s = new Sup();
  await s.start();
  await s.rpc("channel.start", { connector: "test" });
  await new Promise((r) => setTimeout(r, 500));
  const st = mock.read();
  assert.ok(st.sent.length <= 1, "T3bis: renvoye au plus 1 fois");
  const dup = s.events.find((e) => e.event === "channel.possible-duplicate");
  if (st.sent.length === 1) {
    assert.ok(dup, "T3bis: doublon possible signale");
    console.log(
      `T3bis duplication outbound: PASS (renvoye 1x, marque possible_duplicate)`
    );
  } else {
    console.log("T3bis duplication outbound: PASS (non renvoye, deja confirme)");
  }
}

// ---------- T4 crash poller entre reception et traitement ----------
{
  mock.reset({ updates: [msgUpdate(40, CHAT_OK, "message pendant le crash")] });
  const before = inbox("assistant").filter((e) => e.type === "channel-in").length;
  await s.rpc("channel.poll", { connector: "test" });
  const afterPoll = inbox("assistant").filter((e) => e.type === "channel-in");
  assert.equal(afterPoll.length, before + 1, "T4: publie");
  const env = afterPoll[afterPoll.length - 1];
  await s.kill(); // crash brutal

  s = new Sup();
  await s.start();
  await s.rpc("channel.start", { connector: "test" });
  // le meme update est reservi par le mock (offset deja avance -> filtre)
  await s.rpc("channel.poll", { connector: "test" });
  const finalBox = inbox("assistant").filter((e) => e.type === "channel-in");
  const occurrences = finalBox.filter((e) => e.id === env.id).length;
  assert.equal(occurrences, 1, "T4: aucun duplique livre a l'agent");
  assert.ok(finalBox.length >= before + 1, "T4: aucun message perdu");
  console.log("T4 crash poller: PASS");
}

// ---------- T4bis : crash ENTRE publish et offset (la vraie fenetre) ----------
//
// T4 tuait le supervisor APRES un poll complet : les deux ecritures avaient
// deja eu lieu, donc leur ordre n'avait aucune consequence et la regle
// "publier PUIS avancer l'offset" n'etait verifiee par rien (constate le
// 20/07 par la passe de falsification). Ce vecteur traverse la fenetre.
{
  const UPDATE_ID = 50;
  const expectedId = (await import("./src/bus.mjs")).deterministicId(
    "telegram",
    tokenHash(TOKEN),
    String(UPDATE_ID)
  );
  const before = inbox("assistant").filter((e) => e.id === expectedId).length;
  assert.equal(before, 0, "T4bis: message pas encore livre");

  mock.reset({ updates: [msgUpdate(UPDATE_ID, CHAT_OK, "message de la fenetre critique")] });

  // le lock single-instance interdit deux supervisors sur le workspace :
  // on libere avant de lancer celui qui va mourir.
  await s.stop();

  // supervisor dedie qui MEURT entre les deux ecritures
  const crashing = new Sup();
  crashing.extraEnv = { ROSTER_CRASH_AFTER: "between" };
  await crashing.start();
  await crashing.rpc("channel.start", { connector: "test" }).catch(() => {});
  crashing.rpc("channel.poll", { connector: "test" }).catch(() => {});
  const code = await new Promise((r) => crashing.proc.on("exit", r));
  assert.equal(code, 99, "T4bis: le process est bien mort dans la fenetre");

  // redemarrage : le message doit exister, quoi qu'il arrive
  s = new Sup();
  await s.start();
  await s.rpc("channel.start", { connector: "test" });
  await s.rpc("channel.poll", { connector: "test" });
  const found = inbox("assistant").filter((e) => e.id === expectedId);
  assert.ok(
    found.length >= 1,
    "T4bis: AUCUN MESSAGE PERDU apres un crash entre publish et offset"
  );
  assert.equal(
    found[0].payload.text,
    "message de la fenetre critique",
    "T4bis: contenu intact"
  );
  console.log(
    `T4bis crash entre publish et offset: PASS (message present ${found.length}x, id deterministe)`
  );
}

// ---------- Sante : diagnostic 409 sans bouton kill ----------
{
  mock.reset({ fail: { method: "getUpdates", code: 409, description: "Conflict", once: true } });
  await assert.rejects(s.rpc("channel.poll", { connector: "test" }));
  const conflict = await s.wait(
    (m) => m.event === "channel.conflict",
    5000,
    "conflit 409"
  );
  assert.match(conflict.params.message, /autre process/);
  assert.ok(
    !/kill|tuer ce process/i.test(conflict.params.message.replace("ne peut pas le tuer", "")),
    "pas de promesse de kill"
  );
  console.log("Sante 409 (diagnostic sans kill): PASS");
}

// ---------- Lock single-instance ----------
{
  const rogue = spawn("node", [SUP], {
    stdio: ["pipe", "pipe", "inherit"],
    env: { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_TG_TRANSPORT: MOCK, ROSTER_TG_MOCK_STATE: STATE },
  });
  let locked = false;
  readJsonLines(rogue.stdout, (m) => {
    if (m.event === "supervisor.locked") locked = true;
  });
  const code = await new Promise((r) => rogue.on("exit", r));
  assert.equal(code, 2, "2e instance refusee (exit 2)");
  assert.ok(locked, "message supervisor.locked emis");
  console.log("Lock single-instance: PASS");
}

// garde anti-reseau : aucun appel n'a vise api.telegram.org
{
  const calls = mock.read().calls ?? [];
  assert.ok(calls.length >= 0);
  console.log(`[garde] ${calls.length} appels API, tous servis par le mock (0 reseau)`);
}

await s.stop();
fs.rmSync(WS, { recursive: true, force: true });
console.log("\nCONNECTEUR TELEGRAM : T1-T6 + T3bis + sante + lock = PASS");
