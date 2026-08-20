// Helpers PURS de projection des messages entrants de canal (Telegram) dans le
// fil. Extraits de useRoster pour etre testables en node (le reducer vit dans
// un .ts non exporte). Meme intention que src/lib/arbitrage.mjs, partage entre
// le front et ses vecteurs.
//
// Vecteurs : construction de bulle (texte/vocal/photo) + fusion d'un update par
// cle. La regle rouge : une bulle entrante est role:"user", porte sa cle de
// correlation, et un update retrouve SA bulle par cle sans toucher aux autres.

import { test } from "node:test";
import assert from "node:assert/strict";
import { inboundBubble, mergeInboundUpdate } from "./chat-inbound.mjs";

test("bulle texte : role user, source telegram, cle, ni transcription ni media", () => {
  const b = inboundBubble({
    agent: "main",
    key: "tg:jarvis:42",
    kind: "text",
    text: "bonjour agent",
    at: "2026-08-20T10:00:00.000Z",
    via: "tg:jarvis",
  });
  assert.equal(b.role, "user");
  assert.equal(b.kind, "text");
  assert.equal(b.text, "bonjour agent");
  assert.equal(b.done, true);
  assert.equal(b.key, "tg:jarvis:42");
  assert.deepEqual(b.source, { channel: "telegram", via: "tg:jarvis" });
  assert.equal(b.transcription, undefined);
  assert.equal(b.media, undefined);
});

test("bulle vocale : transcription pending, texte vide (pas de mot-a-mot)", () => {
  const b = inboundBubble({
    agent: "main",
    key: "tg:jarvis:43",
    kind: "voice",
    at: "2026-08-20T10:00:01.000Z",
    via: "tg:jarvis",
  });
  assert.equal(b.kind, "voice");
  assert.equal(b.text, "");
  assert.deepEqual(b.transcription, { state: "pending" });
  assert.equal(b.media, undefined);
});

test("bulle photo : media pending, legende dans text", () => {
  const b = inboundBubble({
    agent: "main",
    key: "tg:jarvis:44",
    kind: "photo",
    text: "une capture",
    at: "2026-08-20T10:00:02.000Z",
    via: "tg:jarvis",
  });
  assert.equal(b.kind, "photo");
  assert.equal(b.text, "une capture");
  assert.deepEqual(b.media, { state: "pending" });
  assert.equal(b.transcription, undefined);
});

test("update transcription done : remplit LA bulle par cle, preserve les autres et l'ordre", () => {
  const list = [
    inboundBubble({ agent: "main", key: "tg:jarvis:43", kind: "voice", at: "t1", via: "tg:jarvis" }),
    { role: "assistant", text: "je reponds", done: false, at: "t2" },
  ];
  const next = mergeInboundUpdate(list, {
    agent: "main",
    key: "tg:jarvis:43",
    transcription: { state: "done", text: "salut jarvis", model: "distil-fr", corrections: [] },
  });
  assert.equal(next.length, 2);
  assert.equal(next[0].transcription.state, "done");
  assert.equal(next[0].transcription.text, "salut jarvis");
  assert.equal(next[0].transcription.model, "distil-fr");
  // ordre et voisin intacts
  assert.equal(next[1].text, "je reponds");
  assert.equal(next[1].role, "assistant");
});

test("update media ready : pose le data URI sur la bulle photo par cle", () => {
  const list = [
    inboundBubble({ agent: "main", key: "tg:jarvis:44", kind: "photo", text: "leg", at: "t1", via: "tg:jarvis" }),
  ];
  const next = mergeInboundUpdate(list, {
    agent: "main",
    key: "tg:jarvis:44",
    media: { state: "ready", dataUri: "data:image/jpeg;base64,AAA" },
  });
  assert.equal(next[0].media.state, "ready");
  assert.equal(next[0].media.dataUri, "data:image/jpeg;base64,AAA");
  // la legende (text) n'est pas ecrasee par l'update
  assert.equal(next[0].text, "leg");
});

test("update transcription error : etat error present (jamais un vide silencieux)", () => {
  const list = [
    inboundBubble({ agent: "main", key: "tg:jarvis:45", kind: "voice", at: "t1", via: "tg:jarvis" }),
  ];
  const next = mergeInboundUpdate(list, {
    agent: "main",
    key: "tg:jarvis:45",
    transcription: { state: "error", error: "echec transcription" },
  });
  assert.equal(next[0].transcription.state, "error");
  assert.equal(next[0].transcription.error, "echec transcription");
});

test("update media error : bulle conservee, media en error (jamais perdue)", () => {
  const list = [
    inboundBubble({ agent: "main", key: "tg:jarvis:46", kind: "photo", text: "leg", at: "t1", via: "tg:jarvis" }),
  ];
  const next = mergeInboundUpdate(list, {
    agent: "main",
    key: "tg:jarvis:46",
    media: { state: "error" },
  });
  assert.equal(next.length, 1);
  assert.equal(next[0].media.state, "error");
  assert.equal(next[0].text, "leg");
});

test("update sur cle absente : liste inchangee (l'entrant precede toujours l'update)", () => {
  const list = [
    inboundBubble({ agent: "main", key: "tg:jarvis:47", kind: "text", text: "x", at: "t1", via: "tg:jarvis" }),
  ];
  const next = mergeInboundUpdate(list, {
    agent: "main",
    key: "tg:jarvis:INCONNUE",
    media: { state: "ready", dataUri: "data:image/jpeg;base64,ZZZ" },
  });
  assert.equal(next, list);
});
