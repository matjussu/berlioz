// Commandes CC natives depuis Telegram (Lot L2) - vecteur A SEC (0 SDK, 0 reseau).
//
// Le connecteur (base TelegramConnector) intercepte, dans handleUpdates, un
// message qui est une commande "/nom" de l'ALLOWLIST : il la dispatche
// NATIVEMENT a l'agent lie (callback executerCommande, chemin BRUT, PAS le bus)
// et livre sa sortie au chat d'origine. Hors allowlist -> refus court
// (DEFAUT-DENY). API mockee, bus factice, emit espionne. Aucun reseau.
//
// GARANTIES testees :
//   - une commande de l'allowlist est DISPATCHEE (executerCommande recoit
//     l'agent lie + le texte brut), sa sortie est LIVREE au chat, et AUCUN
//     channel-in n'est publie (le bus est bypasse).
//   - DEFAUT-DENY : une commande HORS allowlist n'est PAS dispatchee, un refus
//     court part dans le chat. (C'est l'assertion que le levier
//     allowlist-telegram-ouverte fait rougir : sous le levier elle est dispatchee.)
//   - un message NORMAL (non commande) suit le chemin channel-in INCHANGE.
//   - UNIVERSALITE (structurel) : un 2e connecteur lie a un AUTRE agent herite du
//     MEME code de base et dispatche a SON this.agent, sans une ligne dediee.
//
// FALSIFICATION (regle 9) : sous ROSTER_SABOTAGE=allowlist-telegram-ouverte, la
// commande hors allowlist passe -> executerCommande est appele -> l'assertion
// "defaut-deny" rougit. test-falsification.mjs l'exige (vert sans levier, rouge
// avec). Usage : node test-commandes-telegram.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TelegramConnector } from "./src/telegram/connector.mjs";

const CHAT = 111;

function monter({ agent = "main" } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "roster-cmd-tg-"));
  fs.writeFileSync(
    path.join(dir, "allowlist.json"),
    JSON.stringify({ chats: { [String(CHAT)]: { paired_at: "2026-01-01" } }, pending: {} })
  );
  fs.writeFileSync(
    path.join(dir, "connector.json"),
    JSON.stringify({ slug: `tg:${agent}`, agent })
  );
  const emitted = [];
  const published = [];
  const sent = []; // sorties Telegram (api.sendMessage)
  const cmdCalls = []; // appels a executerCommande
  const emit = (evt, params) => emitted.push({ evt, params });
  const bus = { publish: (env) => { published.push(env); return env.id; } };
  const api = {
    hash: "HASH",
    setMessageReaction: async () => {},
    getFile: async (fileId) => ({ file_path: `files/${fileId}.jpg` }),
    downloadFile: async () => Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    sendMessage: async ({ chatId, text }) => { sent.push({ chatId, text }); return { message_id: 900 + sent.length }; },
  };
  const executerCommande = async (ag, texte) => { cmdCalls.push({ agent: ag, texte }); return `SORTIE[${texte}]`; };
  const conn = new TelegramConnector({ dir, slug: `tg:${agent}`, agent, api, bus, emit, executerCommande });
  return { conn, emitted, published, sent, cmdCalls, agent };
}

const msg = (updateId, text) => ({
  update_id: updateId,
  message: {
    message_id: 500 + updateId,
    date: 1_770_000_000,
    chat: { id: CHAT, type: "private" },
    from: { id: CHAT, first_name: "Matteo", username: "matjussu" },
    text,
  },
});

test("commande de l'allowlist : dispatchee (agent lie + texte brut), sortie LIVREE au chat, AUCUN channel-in", async () => {
  const m = monter();
  m.conn.handleUpdates([msg(1, "/journal note du jour")]);
  await m.conn.settleMedia();

  assert.equal(m.cmdCalls.length, 1, "executerCommande appele une fois");
  assert.equal(m.cmdCalls[0].agent, "main", "dispatche a l'agent LIE (this.agent)");
  assert.equal(m.cmdCalls[0].texte, "/journal note du jour", "texte BRUT transmis (arguments inclus)");
  assert.equal(m.published.length, 0, "AUCUN channel-in publie (le bus est bypasse, pas d'enrobage [BUS])");
  assert.equal(m.sent.length, 1, "la sortie est livree au chat");
  assert.equal(m.sent[0].chatId, CHAT);
  assert.equal(m.sent[0].text, "SORTIE[/journal note du jour]");
});

test("DEFAUT-DENY : commande HORS allowlist -> NON dispatchee, refus court dans le chat", async () => {
  const m = monter();
  m.conn.handleUpdates([msg(2, "/rm-tout-supprimer")]);
  await m.conn.settleMedia();

  assert.equal(m.cmdCalls.length, 0, "executerCommande N'EST PAS appele (defaut-deny)");
  assert.equal(m.published.length, 0, "pas de channel-in non plus");
  assert.equal(m.sent.length, 1, "un refus court est envoye");
  assert.match(m.sent[0].text, /non autorisee/i, "le refus est explicite");
});

test("message NORMAL (non commande) : chemin channel-in INCHANGE", async () => {
  const m = monter();
  m.conn.handleUpdates([msg(3, "bonjour agent, peux-tu m'aider")]);
  await m.conn.settleMedia();

  assert.equal(m.cmdCalls.length, 0, "pas une commande -> pas de dispatch commande");
  assert.equal(m.published.length, 1, "channel-in publie normalement");
  assert.equal(m.published[0].type, "channel-in");
  assert.equal(m.published[0].to, "main");
});

test("/clear depuis Telegram : passe en COMMANDE (routage /clear->clear-reboot cote supervisor), pas channel-in", async () => {
  const m = monter();
  m.conn.handleUpdates([msg(4, "/clear")]);
  await m.conn.settleMedia();
  assert.equal(m.cmdCalls.length, 1, "clear dispatche comme commande");
  assert.equal(m.cmdCalls[0].texte, "/clear");
  assert.equal(m.published.length, 0, "pas de channel-in pour /clear");
});

test("UNIVERSALITE (structurel) : un 2e connecteur lie a un AUTRE agent herite du meme code et dispatche a SON agent", async () => {
  const m2 = monter({ agent: "autre" });
  m2.conn.handleUpdates([msg(5, "/sync-agents")]);
  await m2.conn.settleMedia();
  assert.equal(m2.cmdCalls.length, 1, "le 2e connecteur intercepte aussi (aucun code dedie)");
  assert.equal(m2.cmdCalls[0].agent, "autre", "il dispatche a SON this.agent, pas 'main'");
  assert.equal(m2.published.length, 0);
});

test("connecteur SANS executerCommande cable : la commande ne casse pas (message court)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "roster-cmd-tg-nc-"));
  fs.writeFileSync(path.join(dir, "allowlist.json"), JSON.stringify({ chats: { [String(CHAT)]: { paired_at: "x" } }, pending: {} }));
  fs.writeFileSync(path.join(dir, "connector.json"), JSON.stringify({ slug: "tg:main", agent: "main" }));
  const sent = [];
  const api = { hash: "H", setMessageReaction: async () => {}, sendMessage: async ({ chatId, text }) => { sent.push({ chatId, text }); return {}; } };
  const conn = new TelegramConnector({ dir, slug: "tg:main", agent: "main", api, bus: { publish: () => "id" }, emit: () => {} });
  conn.handleUpdates([msg(6, "/journal")]);
  await conn.settleMedia();
  assert.equal(sent.length, 1, "une reponse part quand meme");
  assert.match(sent[0].text, /non cablee/i);
});
