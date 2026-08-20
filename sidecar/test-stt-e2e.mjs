// E2E STT vocal : pipeline complet enqueue -> worker -> download -> spawn
// (VRAI binaire berlioz-stt + VRAI modele distil) -> publish, avec Telegram
// MOCKE (getUpdates/getFile/download servent des octets LOCAUX, zero reseau).
//
// Couvre le bout-en-bout demande + les 4 falsifications (regle 9) :
//   1. vocal -> 👀 -> payload.text (transcript distil reel)
//   2. crash-safe : job survit a un restart d'instance (file persistee)
//   3. modele absent -> payload.text="" + transcription.error (pas de crash)
//   4. audio non-Opus -> transcription.error
// + offline : le binaire + le modele sont locaux, le mock download ne touche
//   aucun reseau ; option unshare -n pour couper le reseau pour de vrai.
//
// Usage : BERLIOZ_STT_BIN=... BERLIOZ_STT_MODEL=... node test-stt-e2e.mjs <vocal.oga>

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert";
import { TelegramConnector } from "./src/telegram/connector.mjs";

const BIN = process.env.BERLIOZ_STT_BIN;
const MODEL = process.env.BERLIOZ_STT_MODEL;
const OGA = process.argv[2];
assert(BIN && fs.existsSync(BIN), "BERLIOZ_STT_BIN manquant/invalide");
assert(MODEL && fs.existsSync(MODEL), "BERLIOZ_STT_MODEL manquant/invalide");
assert(OGA && fs.existsSync(OGA), "vocal .oga manquant en argument");

const CHAT = 12345;
const oggBytes = fs.readFileSync(OGA);

function makeDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stt-e2e-"));
  fs.writeFileSync(
    path.join(dir, "connector.json"),
    JSON.stringify({ slug: "tg:test", agent: "agent-test", emoji_vu: "\u{1F440}" })
  );
  fs.writeFileSync(
    path.join(dir, "allowlist.json"),
    JSON.stringify({ chats: { [CHAT]: { name: "Matteo", paired_at: "x" } }, pending: {} })
  );
  return dir;
}

// Mock api : sert des octets LOCAUX. Aucun fetch. downloadPayload injectable
// pour le cas non-Opus.
function makeApi({ downloadPayload = oggBytes, reactions } = {}) {
  return {
    hash: "deadbeef",
    async getFile(fileId) {
      return { file_id: fileId, file_path: "voice/file.oga" };
    },
    async downloadFile(_filePath) {
      return new Uint8Array(downloadPayload);
    },
    async setMessageReaction({ chatId, messageId, emoji }) {
      reactions?.push({ chatId, messageId, emoji });
      return { ok: true };
    },
    async sendMessage() {
      return { message_id: 1 };
    },
  };
}

function makeBus() {
  return { published: [], publish(env) { this.published.push(env); } };
}

function voiceUpdate(updateId = 1) {
  return {
    update_id: updateId,
    message: {
      message_id: 500 + updateId,
      chat: { id: CHAT },
      from: { id: 7, first_name: "Matteo", username: "matjussu" },
      date: 1700000000,
      voice: { file_id: "VOICE_FILEID", mime_type: "audio/ogg", file_size: oggBytes.length },
    },
  };
}

let failures = 0;
function ok(name, cond, extra = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? " -> " + extra : ""}`);
  if (!cond) failures++;
}

// ---- 1. Happy path : vocal -> 👀 -> payload.text (transcript distil reel) ----
{
  const dir = makeDir();
  const reactions = [];
  const bus = makeBus();
  const conn = new TelegramConnector({
    dir, slug: "tg:test", agent: "agent-test",
    api: makeApi({ reactions }), bus,
    stt: { model: MODEL, bin: BIN },
  });
  const n = conn.handleUpdates([voiceUpdate(1)]);
  // La reaction 👀 part en fire-and-forget (ne bloque JAMAIS le poll) : on
  // laisse tourner le microtask avant de l'observer.
  await new Promise((r) => setImmediate(r));
  ok("1a. vocal enqueue (pas publie inline)", n === 1 && bus.published.length === 0);
  ok("1b. ack 👀 immediat a la reception", reactions.length === 1 && reactions[0].emoji === "\u{1F440}");
  ok("1c. offset avance apres enqueue", conn.offset === 2);
  ok("1d. job durablement en file", conn.processSttOnce && fs.existsSync(path.join(dir, "stt", "queue.jsonl")));

  console.log("   ... transcription distil en cours (vrai modele, ~1-2 min selon la duree) ...");
  const did = await conn.processSttOnce();
  ok("1e. worker a traite le job", did === true);
  const env = bus.published[0];
  ok("1f. enveloppe channel-in publiee", !!env && env.type === "channel-in" && env.to === "agent-test");
  ok("1g. payload.text NON vide (transcript)", !!env && typeof env.payload.text === "string" && env.payload.text.trim().length > 0,
     env ? JSON.stringify(env.payload.text.slice(0, 120)) : "");
  ok("1h. metadata transcription (engine/model/source)", !!env && env.payload.transcription?.engine === "berlioz-stt" && env.payload.transcription?.source === "voice");
  const qAfter = fs.readFileSync(path.join(dir, "stt", "queue.jsonl"), "utf8").trim();
  ok("1i. file videe + tmp nettoye apres publish",
     qAfter === "" && !fs.existsSync(path.join(dir, "stt", "tmp", "1.oga")));
  console.log("\n   TRANSCRIPT DISTIL REEL :\n   " + (env?.payload.text ?? "(vide)") + "\n");
}

// ---- 2. Crash-safe : job survit a un restart d'instance ----
{
  const dir = makeDir();
  const bus1 = makeBus();
  const conn1 = new TelegramConnector({
    dir, slug: "tg:test", agent: "agent-test",
    api: makeApi(), bus: bus1, stt: { model: MODEL, bin: BIN },
  });
  conn1.handleUpdates([voiceUpdate(1)]); // enqueue seulement, PAS de worker (= crash avant traitement)
  ok("2a. job persiste avant tout traitement", fs.existsSync(path.join(dir, "stt", "queue.jsonl")) && conn1.processSttOnce && bus1.published.length === 0);

  // NOUVELLE instance sur le MEME dossier = redemarrage du process.
  const bus2 = makeBus();
  const conn2 = new TelegramConnector({
    dir, slug: "tg:test", agent: "agent-test",
    api: makeApi(), bus: bus2, stt: { model: MODEL, bin: BIN },
  });
  console.log("   ... reprise du job apres 'restart' (transcription) ...");
  await conn2.processSttOnce();
  ok("2b. job repris et publie apres restart", bus2.published.length === 1 && bus2.published[0].payload.text.trim().length > 0);
}

// ---- 3. Modele absent -> erreur claire, pas de crash, pas de vide silencieux --
{
  const dir = makeDir();
  const bus = makeBus();
  const conn = new TelegramConnector({
    dir, slug: "tg:test", agent: "agent-test",
    api: makeApi(), bus, stt: { model: "/tmp/modele-inexistant.bin", bin: BIN },
  });
  conn.handleUpdates([voiceUpdate(1)]);
  const did = await conn.processSttOnce();
  const env = bus.published[0];
  ok("3a. worker termine sans crash", did === true && !!env);
  ok("3b. payload.text vide MAIS transcription.error present (regle 9)",
     !!env && env.payload.text === "" && typeof env.payload.transcription?.error === "string",
     env?.payload.transcription?.error);
}

// ---- 4. Audio non-Opus -> code 4 -> error marker ----
{
  const dir = makeDir();
  const bus = makeBus();
  const conn = new TelegramConnector({
    dir, slug: "tg:test", agent: "agent-test",
    api: makeApi({ downloadPayload: Buffer.from("ceci n'est pas de l'ogg opus") }),
    bus, stt: { model: MODEL, bin: BIN },
  });
  conn.handleUpdates([voiceUpdate(1)]);
  await conn.processSttOnce();
  const env = bus.published[0];
  ok("4a. non-Opus -> error marker, pas de crash",
     !!env && env.payload.text === "" && typeof env.payload.transcription?.error === "string",
     env?.payload.transcription?.error);
}

console.log(`\n${failures === 0 ? "TOUS VERTS" : failures + " ECHEC(S)"}`);
process.exit(failures === 0 ? 0 : 1);
