// E2E messages Telegram entrants : sur le SUPERVISOR REEL (process spawn,
// transport mocke), un message produit A LA FOIS l'evenement d'affichage
// `chat.inbound` (qui atteint le client par le meme `write` que channel.*) ET
// le `channel-in` dans l'inbox de l'agent (chemin d'ENTREE, inchange). C'est la
// jonction que les vecteurs unite ne peuvent pas atteindre : le cablage
// emit -> write au VRAI site d'instanciation du connecteur.
//
// Le telechargement photo n'est PAS couvert ici : le transport mocke ne sert
// que les methodes Bot API, pas le download de fichier. Ce chemin (succes et
// echec, data URI) est couvert a sec dans test-messages-telegram.mjs.
//
// Usage : node test-messages-telegram-e2e.mjs

import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const MOCK = path.join(__dirname, "test/telegram-mock.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-msg-e2e-"));
const STATE = path.join(WS, "mock-state.json");
const TOKEN = "123456:TEST-TOKEN-FACTICE-ROSTER";
const CHAT = 111;

const mock = {
  write: (s) => fs.writeFileSync(STATE, JSON.stringify(s, null, 2) + "\n"),
  reset: (extra = {}) => mock.write({ updates: [], calls: [], sent: [], reactions: [], ...extra }),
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
        ROSTER_CANAL_SANS_BOUCLE: "1",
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
  wait(pred, ms = 10_000, label = "") {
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
}

const inbox = (slug) => {
  const p = path.join(WS, "agents", slug, "bus", "inbox.jsonl");
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
};

const SLUG = "tg:test";
const s = new Sup();
await s.start();
await s.rpc("agent.create", { slug: "assistant", name: "Assistant" });
await s.rpc("channel.create", { name: "test", agent: "assistant", token: TOKEN });
await s.rpc("channel.start", { connector: "test" });
await s.rpc("channel.pairing.approve", { connector: "test", chat_id: CHAT });

let failed = false;
const check = (label, fn) => {
  try {
    fn();
    console.log(`${label}: PASS`);
  } catch (e) {
    failed = true;
    console.error(`${label}: FAIL -> ${e.message}`);
  }
};

// ---------- TEXTE : chat.inbound (affichage) ET channel-in (entree) ----------
{
  const before = inbox("assistant").length;
  mock.reset({
    updates: [
      {
        update_id: 10,
        message: {
          message_id: 510,
          date: 1_770_000_000,
          chat: { id: CHAT, type: "private" },
          from: { id: CHAT, first_name: "Matteo", username: "matjussu" },
          text: "salut depuis telegram",
        },
      },
    ],
  });
  await s.rpc("channel.poll", { connector: "test" });
  const evt = await s.wait((m) => m.event === "chat.inbound", 5000, "chat.inbound texte");

  check("E2E texte - chat.inbound (affichage)", () => {
    assert.equal(evt.params.agent, "assistant", "range par slug agent");
    assert.equal(evt.params.kind, "text");
    assert.equal(evt.params.key, `${SLUG}:510`);
    assert.equal(evt.params.text, "salut depuis telegram");
    assert.equal(evt.params.via, SLUG);
  });
  check("E2E texte - channel-in (entree agent INCHANGEE)", () => {
    const box = inbox("assistant");
    assert.equal(box.length, before + 1, "un channel-in de plus dans l'inbox");
    const env = box[box.length - 1];
    assert.equal(env.type, "channel-in");
    assert.equal(env.payload.text, "salut depuis telegram");
  });
}

// ---------- VOCAL : bulle pending affichee, entree DIFFEREE (worker STT) ----------
{
  const before = inbox("assistant").length;
  mock.reset({
    updates: [
      {
        update_id: 20,
        message: {
          message_id: 520,
          date: 1_770_000_100,
          chat: { id: CHAT, type: "private" },
          from: { id: CHAT, first_name: "Matteo", username: "matjussu" },
          voice: { file_id: "vo_e2e", mime_type: "audio/ogg", file_size: 4096 },
        },
      },
    ],
  });
  await s.rpc("channel.poll", { connector: "test" });
  const evt = await s.wait(
    (m) => m.event === "chat.inbound" && m.params.kind === "voice",
    5000,
    "chat.inbound voice"
  );
  check("E2E vocal - chat.inbound voice pending", () => {
    assert.equal(evt.params.key, `${SLUG}:520`);
    assert.equal(evt.params.text, "");
  });
  check("E2E vocal - PAS de channel-in immediat (differe apres STT)", () => {
    assert.equal(inbox("assistant").length, before, "le vocal n'entre qu'apres transcription");
  });
}

await s.stop();
if (failed) {
  console.error("\nMESSAGES TELEGRAM E2E : FAIL");
  process.exit(1);
}
console.log("\nMESSAGES TELEGRAM E2E (texte 2 chemins + vocal pending/differe) : PASS");
