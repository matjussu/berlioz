// VECTEUR test-verrou-destination (Partie B, ordre 2026-09-09-1634).
//
// LE TROU, MESURE LE 09/09. Un agent choisissait librement le destinataire de
// ses envois : `resoudreDestination` honorait tout `chat_id` present, en
// PREMIERE ligne, avant toute verification ; `deliverOut` ne regardait jamais si
// le chat etait appaire ; et le graphe ne borne pas agent -> connecteur, donc un
// agent pouvait meme emettre avec le bot d'un AUTRE agent. Verifie
// empiriquement : texte ET photo partis vers un chat non appaire, sans trace.
//
// Trois verrous, et ils sont volontairement REDONDANTS - #1 et #2 au routage,
// #3 au bord du reseau. Si une resolution future se trompe, ou si un chemin
// d'envoi neuf oublie le routage, le dernier rempart tient encore.
//
// LA DISCIPLINE DE CE VECTEUR : chaque verrou est teste DANS LES DEUX SENS.
// Un verrou qui refuse TOUT serait vert a un test de securite et casserait
// Telegram en production. Donc pour chacun : d'abord le legitime PASSE, ensuite
// l'interdit est REFUSE. Le controle positif n'est pas une politesse, c'est ce
// qui distingue "ca protege" de "ca ne marche plus".
//
// Usage : node sidecar/test-verrou-destination.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TelegramConnector } from "./src/telegram/connector.mjs";
import { autoriseEnvoiConnecteur, chatIdEstAutorise } from "./src/verrou-destination.mjs";

const CHAT_MATTEO = 7423748934;   // appaire
const CHAT_INCONNU = 999000111;   // JAMAIS appaire

function monter() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verrou-dest-"));
  fs.writeFileSync(
    path.join(dir, "allowlist.json"),
    JSON.stringify({ chats: { [String(CHAT_MATTEO)]: { paired_at: "2026-01-01" } }, pending: {} })
  );
  fs.writeFileSync(
    path.join(dir, "connector.json"),
    JSON.stringify({ slug: "tg:test1", agent: "jarvis", emoji_vu: "x" })
  );
  const envois = [];
  const api = {
    hash: "H",
    sendMessage: async (a) => (envois.push({ m: "sendMessage", chatId: a.chatId }), { message_id: 1 }),
    sendPhoto: async (a) => (envois.push({ m: "sendPhoto", chatId: a.chatId }), { message_id: 2 }),
    setMessageReaction: async () => {},
  };
  const conn = new TelegramConnector({
    dir, slug: "tg:test1", agent: "jarvis", api,
    bus: { publish: (e) => e.id, ack: () => {} }, emit: () => {},
  });
  const traces = () =>
    fs.existsSync(path.join(dir, "sent.jsonl"))
      ? fs.readFileSync(path.join(dir, "sent.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
      : [];
  return { conn, envois, traces };
}

let n = 0;
const env = (payload, from = "jarvis") => ({
  id: `v-${++n}`, ts: new Date().toISOString(), from, to: "tg:test1",
  type: "info", reply_to: null, payload,
});

// --- VERROU #3, SENS LEGITIME : un chat APPAIRE recoit. ---
//
// En premier, hors de tout refus. Si ce bloc echouait, tous les "rien n'est
// parti" qui suivent seraient vrais pour la mauvaise raison : un connecteur
// mort ne prouve aucune securite.
{
  const { conn, envois } = monter();
  await conn.deliverOut(env({ chat_id: CHAT_MATTEO, text: "bonjour Matteo" }));
  assert.equal(envois.length, 1, "CONTROLE POSITIF : un chat appaire recoit bien");
  assert.equal(envois[0].chatId, CHAT_MATTEO, "et c'est le bon chat");
  console.log("OK controle positif : le chat appaire recoit (le connecteur livre)");
}

// --- VERROU #3, SENS INTERDIT : un chat NON appaire ne recoit rien. ---
{
  const { conn, envois, traces } = monter();
  const e = env({ chat_id: CHAT_INCONNU, text: "message vers un inconnu" });
  const err = await conn.deliverOut(e).then(() => null, (x) => x);

  assert.ok(err, "l'envoi vers un chat non appaire doit ECHOUER");
  assert.match(String(err.message), /pas appaire/, "le refus nomme la raison");
  assert.equal(err.permanent, true, "le refus est marque PERMANENT (message poison : on n'y reviendra pas)");
  assert.equal(envois.length, 0, "RIEN n'est parti vers le chat non appaire");
  assert.ok(!traces().some((t) => t.status === "sent"), "aucune trace 'sent' (discipline D2 : pas de succes invente)");
  console.log("OK verrou #3 : un chat non appaire ne recoit rien, refus nomme et permanent");
}

// --- La trace de refus definitif existe et porte sa raison. ---
//
// Acker sans tracer transformerait un refus en disparition. On verifie que la
// raison SURVIT au moment ou l'on cesse de retenter.
{
  const { conn, traces } = monter();
  const e = env({ chat_id: CHAT_INCONNU, text: "x" });
  await conn.deliverOut(e).catch(() => {});
  conn.tracerRefusDefinitif(e, "le chat n'est pas appaire");

  const t = traces().find((x) => x.envelope_id === e.id && x.status === "refuse-definitivement");
  assert.ok(t, "un refus definitif laisse une trace dans le journal d'envoi");
  assert.equal(t.from, "jarvis", "la trace dit QUI a emis");
  assert.match(t.raison, /appaire/, "et POURQUOI ca a ete refuse");
  assert.notEqual(t.status, "sent", "le statut n'est PAS 'sent' : un refus se nomme comme un refus");
  console.log("OK refus definitif : trace, attribue, motive - jamais une disparition silencieuse");
}

// --- Une image vers un chat non appaire est refusee AVANT toute resolution. ---
{
  const { conn, envois } = monter();
  const err = await conn
    .deliverOut(env({ chat_id: CHAT_INCONNU, text: "photo", image: { ref: "img:peu-importe" } }))
    .then(() => null, (x) => x);
  assert.ok(err, "refuse");
  assert.match(String(err.message), /pas appaire/, "c'est le PAIRAGE qui refuse, pas la ref");
  assert.equal(envois.length, 0, "aucune photo ne part");
  console.log("OK verrou #3 sur image : le pairage tranche avant la resolution d'image");
}

// --- VERROU #1 : un agent n'ecrit que par SON connecteur. Les deux sens. ---
{
  const HUB = "hub";
  const p = { agentDuConnecteur: "jarvis", connecteur: "tg:test1", hubSlug: HUB };

  // SENS LEGITIME d'abord. Un verrou qui refuserait ces deux cas serait vert au
  // test de securite et couperait Telegram : l'agent ne pourrait plus repondre,
  // et le hub ne pourrait plus pousser une demande d'approbation.
  assert.equal(autoriseEnvoiConnecteur({ from: "jarvis", ...p }).ok, true,
    "CONTROLE POSITIF : l'agent du connecteur passe");
  assert.equal(autoriseEnvoiConnecteur({ from: HUB, ...p }).ok, true,
    "CONTROLE POSITIF : le hub passe (push d'approbation, reponse de commande)");

  // SENS INTERDIT : un autre agent, avec le bot qui n'est pas le sien.
  const refus = autoriseEnvoiConnecteur({ from: "claudette", ...p });
  assert.equal(refus.ok, false, "un AUTRE agent est refuse");
  assert.match(refus.raison, /n'est pas l'agent du connecteur/, "le refus dit pourquoi");
  assert.match(refus.raison, /jarvis/, "et nomme l'agent attendu");
  console.log("OK verrou #1 : agent propre + hub passent, un autre agent est refuse");
}

// --- VERROU #2 : le chat_id d'un agent est ignore, celui du hub est lu. ---
{
  const HUB = "hub";
  assert.equal(chatIdEstAutorise({ from: HUB, hubSlug: HUB }), true,
    "CONTROLE POSITIF : le hub garde le droit de poser un chat_id (mesure : 4 fois sur 135, lui seul)");
  assert.equal(chatIdEstAutorise({ from: "jarvis", hubSlug: HUB }), false,
    "un agent ne choisit plus son destinataire");
  assert.equal(chatIdEstAutorise({ from: "claudette", hubSlug: HUB }), false,
    "aucun agent, pas seulement celui du connecteur");
  console.log("OK verrou #2 : chat_id lu du hub seul, ignore de tout agent");
}

console.log("\ntest-verrou-destination : TOUT VERT");
