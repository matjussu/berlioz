// Emissions d'AFFICHAGE des messages entrants Telegram dans le fil Berlioz.
//
// Le connecteur, en plus de publier le channel-in vers l'agent (chemin
// d'ENTREE, inchange), emet des evenements d'AFFICHAGE : `chat.inbound` a la
// reception, `chat.inbound.update` quand un travail asynchrone aboutit
// (transcription STT, telechargement photo en data URI). Ces vecteurs isolent
// le connecteur : API mockee, bus factice, `emit` espionne. Aucun reseau.
//
// Falsifications dediees (regle 9, une garantie qui sait echouer) :
//   - STT KO -> update transcription {state:"error"} (jamais un vide muet)
//   - download photo KO -> update media {state:"error"}, la bulle survit
//
// Usage : node test-messages-telegram.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TelegramConnector } from "./src/telegram/connector.mjs";

const CHAT = 111;

/** Monte un connecteur isole : dir temp appaire, bus factice, emit espionne,
 *  API mockee. `timeline` ordonne emits et publishs pour asserter l'ordre. */
function monter({ apiOverrides = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "roster-msg-"));
  fs.writeFileSync(
    path.join(dir, "allowlist.json"),
    JSON.stringify({ chats: { [String(CHAT)]: { paired_at: "2026-01-01" } }, pending: {} })
  );
  fs.writeFileSync(
    path.join(dir, "connector.json"),
    JSON.stringify({ slug: "tg:jarvis", agent: "main", emoji_vu: "\u{1F440}" })
  );
  const timeline = [];
  const emitted = [];
  const published = [];
  const emit = (evt, params) => {
    emitted.push({ evt, params });
    timeline.push({ t: "emit", evt });
  };
  const bus = {
    publish: (env) => {
      published.push(env);
      timeline.push({ t: "publish", type: env.type });
      return env.id;
    },
  };
  const api = {
    hash: "HASH",
    setMessageReaction: async () => {},
    getFile: async (fileId) => ({ file_path: `files/${fileId}.jpg` }),
    downloadFile: async () => Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    ...apiOverrides,
  };
  const conn = new TelegramConnector({ dir, slug: "tg:jarvis", agent: "main", api, bus, emit });
  const findEmit = (evt) => emitted.filter((e) => e.evt === evt);
  return { conn, emitted, published, timeline, findEmit };
}

const msg = (updateId, extra) => ({
  update_id: updateId,
  message: {
    message_id: 500 + updateId,
    date: 1_770_000_000,
    chat: { id: CHAT, type: "private" },
    from: { id: CHAT, first_name: "Matteo", username: "matjussu" },
    ...extra,
  },
});

test("texte : chat.inbound (kind text) emis, AVANT le publish vers l'agent", () => {
  const { conn, findEmit, published, timeline } = monter();
  conn.handleUpdates([msg(1, { text: "bonjour agent" })]);

  const ins = findEmit("chat.inbound");
  assert.equal(ins.length, 1);
  const p = ins[0].params;
  assert.equal(p.agent, "main");
  assert.equal(p.kind, "text");
  assert.equal(p.key, "tg:jarvis:501");
  assert.equal(p.text, "bonjour agent");
  assert.equal(p.via, "tg:jarvis");

  // Chemin d'entree agent INCHANGE : le channel-in part toujours vers l'agent.
  assert.equal(published.length, 1);
  assert.equal(published[0].type, "channel-in");
  assert.equal(published[0].to, "main");

  // Ordre entrant-avant-reponse : la bulle est posee AVANT la publication qui
  // declenchera la reponse de l'agent.
  const iEmit = timeline.findIndex((x) => x.t === "emit" && x.evt === "chat.inbound");
  const iPub = timeline.findIndex((x) => x.t === "publish");
  assert.ok(iEmit >= 0 && iPub >= 0 && iEmit < iPub, "chat.inbound doit preceder le publish");
});

test("photo : bulle sync, mais AUCUN channel-in agent sync (livraison unique async, revision D1)", async () => {
  const { conn, findEmit, published } = monter();
  conn.handleUpdates([
    msg(2, {
      caption: "une capture",
      photo: [
        { file_id: "ph_small", file_size: 100 },
        { file_id: "ph_big", file_size: 2000 },
      ],
    }),
  ]);
  const p = findEmit("chat.inbound")[0].params;
  assert.equal(p.kind, "photo");
  assert.equal(p.key, "tg:jarvis:502");
  assert.equal(p.text, "une capture");
  // Revision D1 (22/08) : la photo ne publie PLUS de channel-in #1 sync
  // (file_id-seul) qui provoquait un tour "je ne peux pas". Zero publish sync.
  assert.equal(published.length, 0, "aucun channel-in agent au moment de la reception");
  // La livraison agent UNIQUE arrive quand l'image est traitee (ici sans magasin
  // -> caption + attachments, une seule enveloppe).
  await conn.settleMedia();
  assert.equal(published.length, 1, "une SEULE livraison agent, apres traitement");
  assert.equal(published[0].type, "channel-in");
  assert.equal(published[0].payload.text, "une capture");
});

test("photo : chat.inbound.update media ready avec data URI apres telechargement", async () => {
  const { conn, findEmit } = monter();
  conn.handleUpdates([
    msg(3, { caption: "cap", photo: [{ file_id: "ph_big", file_size: 2000 }] }),
  ]);
  await conn.settleMedia();
  const ups = findEmit("chat.inbound.update");
  assert.equal(ups.length, 1);
  const p = ups[0].params;
  assert.equal(p.key, "tg:jarvis:503");
  assert.equal(p.media.state, "ready");
  // 0xFF 0xD8 0xFF 0xE0 -> base64 "/9j/4A=="
  assert.equal(p.media.dataUri, "data:image/jpeg;base64,/9j/4A==");
});

test("FALSIFICATION download photo KO : update media error, bulle jamais perdue", async () => {
  const { conn, findEmit } = monter({
    apiOverrides: {
      getFile: async () => {
        throw new Error("reseau coupe");
      },
    },
  });
  conn.handleUpdates([
    msg(4, { caption: "cap", photo: [{ file_id: "ph_big", file_size: 2000 }] }),
  ]);
  await conn.settleMedia();
  // La bulle (chat.inbound) a bien ete posee...
  assert.equal(findEmit("chat.inbound").length, 1);
  // ...et l'echec est signale, pas tu.
  const ups = findEmit("chat.inbound.update");
  assert.equal(ups.length, 1);
  assert.equal(ups[0].params.media.state, "error");
});

test("vocal : chat.inbound (transcription pending) a la reception, PAS de publish immediat", () => {
  const { conn, findEmit, published } = monter();
  conn.handleUpdates([msg(5, { voice: { file_id: "vo_1", mime_type: "audio/ogg", file_size: 3000 } })]);
  const p = findEmit("chat.inbound")[0].params;
  assert.equal(p.kind, "voice");
  assert.equal(p.key, "tg:jarvis:505");
  assert.equal(p.text, "");
  // Le vocal n'est PAS publie ici : il part apres transcription (worker STT).
  assert.equal(published.length, 0);
});

test("vocal : chat.inbound.update transcription done apres processSttOnce", async () => {
  const { conn, findEmit, published } = monter();
  conn.handleUpdates([msg(6, { voice: { file_id: "vo_2", file_size: 3000 } })]);
  // Transcription injectee (pas de binaire reel) : on teste le cablage d'emission.
  conn.transcribe = async () => ({ ok: true, text: "salut jarvis", model: "distil-fr", duration_s: 1 });
  await conn.processSttOnce();

  // Le channel-in transcrit part vers l'agent (chemin d'entree inchange)...
  assert.equal(published.length, 1);
  assert.equal(published[0].type, "channel-in");
  assert.equal(published[0].payload.text, "salut jarvis");
  // ...et l'affichage recoit la transcription en bloc.
  const p = findEmit("chat.inbound.update")[0].params;
  assert.equal(p.key, "tg:jarvis:506");
  assert.equal(p.transcription.state, "done");
  assert.equal(p.transcription.text, "salut jarvis");
  assert.equal(p.transcription.model, "distil-fr");
});

test("FALSIFICATION STT KO : chat.inbound.update transcription error (jamais muet)", async () => {
  const { conn, findEmit } = monter();
  conn.handleUpdates([msg(7, { voice: { file_id: "vo_3", file_size: 3000 } })]);
  conn.transcribe = async () => ({ ok: false, error: "echec transcription" });
  await conn.processSttOnce();
  const p = findEmit("chat.inbound.update")[0].params;
  assert.equal(p.transcription.state, "error");
  assert.equal(p.transcription.error, "echec transcription");
});
