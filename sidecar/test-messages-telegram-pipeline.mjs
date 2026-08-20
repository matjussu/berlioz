// PIPELINE REEL des messages entrants Telegram : supervisor spawn, BOUCLE
// d'ecoute REELLE (pas de channel.poll manuel), transport Bot API mocke +
// transport FICHIER mocke (fixture JPEG) + binaire STT STUB. Prouve que les
// etats FINAUX d'affichage emergent du pipeline complet :
//   - photo : chat.inbound.update media {state:"ready", dataUri:"data:image/jpeg,.."}
//   - vocal : chat.inbound.update transcription {state:"done", text}
// C'est la meme chaine que celle servie a la webview (emit -> write). De-risque
// la spec de regression visuelle : si ces events sortent ici, la webview n'a
// plus qu'a les rendre.
//
// Usage : node test-messages-telegram-pipeline.mjs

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
const FILE_MOCK = path.join(__dirname, "test/telegram-file-mock.mjs");
const STT_STUB = path.join(__dirname, "test/berlioz-stt-stub.mjs");
const FIXTURE = path.join(__dirname, "test/fixtures/photo.jpg");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-msg-pipe-"));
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
        ROSTER_TG_FILE_TRANSPORT: FILE_MOCK,
        ROSTER_TG_MOCK_STATE: STATE,
        BERLIOZ_STT_BIN: STT_STUB,
        BERLIOZ_STT_MODEL: FIXTURE,
        ROSTER_POLL_INTERVAL_MS: "200",
        // Boucle d'ecoute REELLE : PAS de ROSTER_CANAL_SANS_BOUCLE.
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
}

const s = new Sup();
await s.start();
await s.rpc("agent.create", { slug: "assistant", name: "Assistant" });
await s.rpc("channel.create", { name: "test", agent: "assistant", token: TOKEN });
await s.rpc("channel.start", { connector: "test" });
await s.rpc("channel.pairing.approve", { connector: "test", chat_id: CHAT });

const base = {
  date: 1_770_000_000,
  chat: { id: CHAT, type: "private" },
  from: { id: CHAT, first_name: "Matteo", username: "matjussu" },
};
// La boucle reelle va poller ces updates toute seule.
mock.reset({
  updates: [
    { update_id: 10, message: { message_id: 610, ...base, text: "message texte de test" } },
    {
      update_id: 11,
      message: {
        message_id: 611,
        ...base,
        caption: "une photo de test",
        photo: [{ file_id: "ph_big", file_size: 5119 }],
      },
    },
    { update_id: 12, message: { message_id: 612, ...base, voice: { file_id: "vo_1", file_size: 4096 } } },
  ],
});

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

// Photo : la bulle puis l'image en data URI.
const photoUp = await s.wait(
  (m) => m.event === "chat.inbound.update" && m.params.key === "tg:test:611",
  10_000,
  "photo media ready"
);
check("PIPELINE photo - media ready en data URI JPEG", () => {
  assert.equal(photoUp.params.media.state, "ready");
  assert.match(photoUp.params.media.dataUri, /^data:image\/jpeg;base64,/);
  assert.ok(photoUp.params.media.dataUri.length > 200, "le data URI porte des octets");
});

// Vocal : la transcription en bloc via le stub STT.
const voiceUp = await s.wait(
  (m) => m.event === "chat.inbound.update" && m.params.key === "tg:test:612",
  15_000,
  "voice transcription done"
);
check("PIPELINE vocal - transcription done via pipeline reel", () => {
  assert.equal(voiceUp.params.transcription.state, "done");
  assert.equal(voiceUp.params.transcription.text, "salut Jarvis, un vocal de test");
  assert.equal(voiceUp.params.transcription.model, "distil-fr-stub");
});

// Les 3 bulles d'entree ont bien ete emises.
check("PIPELINE - 3 chat.inbound (texte/photo/vocal)", () => {
  const kinds = s.events.filter((m) => m.event === "chat.inbound").map((m) => m.params.kind).sort();
  assert.deepEqual(kinds, ["photo", "text", "voice"]);
});

await s.stop();
if (failed) {
  console.error("\nMESSAGES TELEGRAM PIPELINE : FAIL");
  process.exit(1);
}
console.log("\nMESSAGES TELEGRAM PIPELINE (photo data URI + vocal transcrit, boucle reelle) : PASS");
