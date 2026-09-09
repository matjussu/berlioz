// VECTEUR test-photo-sortante (D2, defaut mesure en heberge le 09/09).
//
// LE DEFAUT, TEL QU'IL S'EST PRODUIT. Jarvis publie un message portant une
// image ; `bus_publish` repond "message publie" ; le connecteur envoie le TEXTE
// SEUL ; la trace d'envoi ecrit `status:"sent"` avec un vrai
// `telegram_message_id` ; le bus est ack. Matteo ne recoit jamais la photo.
// Enveloppe reelle 01870b2d-842d-44ef-a986-4af6cc29cf08, trace
// `telegram_message_id:177` le 09/09 a 11:45:21.
//
// LA GARANTIE N'EST DONC PAS "la photo part". C'est : LE SYSTEME N'ENREGISTRE
// JAMAIS UN SUCCES POUR UNE LIVRAISON PARTIELLE. Une photo qui ne part pas est
// un incident ; une photo qui ne part pas ET qui se trace "sent" est un
// incident que plus personne ne viendra chercher. C'est la seconde qu'on ferme.
//
// FALSIFICATION (regle 9) : ROSTER_SABOTAGE=photo-sortante-muette remet le
// silence (deliverOut ignore l'image, texte seul, trace "sent") -> ce vecteur
// DOIT rougir.
//
// Usage : node sidecar/test-photo-sortante.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TelegramConnector } from "./src/telegram/connector.mjs";
import { creerMagasinImages } from "./src/image-store.mjs";
import { MAX_PHOTO_UPLOAD_BYTES } from "./src/telegram/api.mjs";

const CHAT = 4242;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);

function monter({ withStore = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "roster-photo-out-"));
  fs.writeFileSync(
    path.join(dir, "allowlist.json"),
    JSON.stringify({ chats: { [String(CHAT)]: { paired_at: "2026-01-01" } }, pending: {} })
  );
  fs.writeFileSync(
    path.join(dir, "connector.json"),
    JSON.stringify({ slug: "tg:jarvis", agent: "jarvis", emoji_vu: "\u{1F440}" })
  );
  const envois = [];   // tout ce qui est REELLEMENT parti vers Telegram
  const acks = [];
  const emitted = [];
  const bus = { publish: (env) => env.id, ack: (slug, id) => acks.push({ slug, id }) };
  let nextMsgId = 900;
  const api = {
    hash: "HASH",
    sendMessage: async (a) => (envois.push({ methode: "sendMessage", ...a }), { message_id: ++nextMsgId }),
    sendPhoto: async (a) => (envois.push({ methode: "sendPhoto", ...a }), { message_id: ++nextMsgId }),
    setMessageReaction: async () => {},
  };
  const imageStore = withStore ? creerMagasinImages() : null;
  const conn = new TelegramConnector({
    dir, slug: "tg:jarvis", agent: "jarvis", api, bus,
    emit: (evt, params) => emitted.push({ evt, params }), imageStore,
  });
  // Les traces d'envoi sont lues sur le DISQUE, la ou elles vivent : c'est
  // l'enregistrement dont on veut prouver qu'il ne ment pas.
  const traces = (id) =>
    fs.existsSync(path.join(dir, "sent.jsonl"))
      ? fs.readFileSync(path.join(dir, "sent.jsonl"), "utf8").split("\n").filter(Boolean)
          .map((l) => JSON.parse(l)).filter((r) => r.envelope_id === id)
      : [];
  return { conn, envois, acks, emitted, imageStore, traces };
}

let n = 0;
const enveloppe = (payload) => ({
  id: `env-${++n}`, ts: new Date().toISOString(), from: "jarvis", to: "tg:jarvis",
  type: "info", reply_to: null, payload: { chat_id: CHAT, ...payload },
});

// --- CONTROLE POSITIF : le harnais sait livrer. ---
//
// D'abord, hors de toute image. Sans lui, un "sendPhoto jamais appele" plus bas
// pourrait vouloir dire "rien ne part de ce harnais", et on lirait un defaut la
// ou l'instrument est mort.
{
  const { conn, envois, acks, traces } = monter();
  const env = enveloppe({ text: "juste du texte" });
  await conn.deliverOut(env);
  assert.equal(envois.length, 1, "un envoi part");
  assert.equal(envois[0].methode, "sendMessage", "un payload sans image passe par sendMessage");
  assert.equal(envois[0].text, "juste du texte");
  assert.ok(traces(env.id).some((t) => t.status === "sent"), "trace 'sent' pour un envoi REELLEMENT complet");
  assert.equal(acks.length, 1, "le bus est ack");
  console.log("OK controle positif : le harnais livre un texte et le trace");
}

// --- LA PROPRIETE : une image passee par le magasin part VRAIMENT en photo. ---
{
  const { conn, envois, acks, imageStore, traces } = monter();
  const ref = imageStore.poser({ data: PNG.toString("base64"), media_type: "image/png", size: PNG.length });
  const env = enveloppe({ text: "Screen des reglages.", image: { ref } });
  await conn.deliverOut(env);

  // Assertion INCONDITIONNELLE : c'est elle que le levier fait rougir. Sous
  // photo-sortante-muette, deliverOut retombe sur sendMessage et cette ligne
  // casse - au lieu que le vecteur adapte son attente au sabotage.
  const photo = envois.find((e) => e.methode === "sendPhoto");
  assert.ok(photo, `une image demandee doit partir en sendPhoto (parti: ${JSON.stringify(envois.map((e) => e.methode))})`);
  assert.ok(photo.bytes.equals(PNG), "ce sont les OCTETS du magasin qui partent, pas un substitut");
  assert.equal(photo.mimeType, "image/png", "le type MIME suit l'image");
  assert.equal(photo.caption, "Screen des reglages.", "le texte devient la legende de la photo");
  assert.equal(photo.chatId, CHAT, "vers le bon chat");
  assert.ok(traces(env.id).some((t) => t.status === "sent"), "trace 'sent' - ici elle est MERITEE");
  assert.equal(acks.length, 1, "le bus est ack apres un envoi complet");
  console.log("OK une image du magasin part en vraie photo");
}

// --- LA GARANTIE : une livraison PARTIELLE echoue, elle ne se trace pas 'sent'. ---
//
// Ref morte (expiree/inconnue). C'est le cas ou le systeme AURAIT pu degrader
// vers un texte seul en silence. Il doit refuser.
{
  const { conn, envois, acks, traces } = monter();
  const env = enveloppe({ text: "avec une image morte", image: { ref: "img:cadavre" } });
  await assert.rejects(
    () => conn.deliverOut(env),
    /inconnue ou expiree/,
    "une ref morte doit FAIRE ECHOUER l'envoi, en nommant la raison"
  );
  assert.equal(envois.length, 0, "RIEN n'est parti : pas de repli silencieux vers le texte seul");
  assert.ok(!traces(env.id).some((t) => t.status === "sent"), "AUCUNE trace 'sent' : le systeme n'enregistre pas un succes qu'il n'a pas eu");
  assert.equal(acks.length, 0, "le bus n'est PAS ack : le message reste livrable, le defaut reste visible");
  console.log("OK ref morte : echec nomme, aucune trace 'sent', aucun ack");
}

// --- LA GARANTIE, forme 2 : le payload EXACT du 09/09 (attachments) est refuse. ---
//
// C'est la forme que Jarvis avait employee et que le systeme avalait en
// silence. Elle est desormais refusee EXPLICITEMENT, et le refus nomme la forme
// a utiliser - refuser sans dire quoi faire ne ferait que deplacer le silence.
{
  const { conn, envois, acks, traces } = monter();
  const env = enveloppe({
    text: "Screen complet des reglages de l'agent Jarvis.",
    attachments: [{ type: "image", mimeType: "image/png", path: "/tmp/reglages-jarvis-09-09.png" }],
  });
  await assert.rejects(
    () => conn.deliverOut(env),
    /image: { ref/,
    "le refus doit nommer la forme supportee (magasin), pas seulement dire non"
  );
  assert.equal(envois.length, 0, "rien n'est parti");
  assert.ok(!traces(env.id).some((t) => t.status === "sent"), "aucune trace 'sent' pour le payload du 09/09");
  assert.equal(acks.length, 0, "aucun ack");
  console.log("OK payload du 09/09 (attachments/path) : refuse et explique, plus jamais avale");
}

// --- Sans magasin branche, une image demandee echoue aussi (pas de texte muet). ---
{
  const { conn, envois, traces } = monter({ withStore: false });
  const env = enveloppe({ text: "image sans magasin", image: { ref: "img:peu-importe" } });
  await assert.rejects(() => conn.deliverOut(env), /magasin d'images/, "sans magasin, l'echec est nomme");
  assert.equal(envois.length, 0, "rien n'est parti");
  assert.ok(!traces(env.id).some((t) => t.status === "sent"), "aucune trace 'sent'");
  console.log("OK sans magasin : echec nomme plutot que texte seul");
}

// --- Legende trop longue : la photo part quand meme, le reste suit. ---
//
// Telegram borne une legende a 1024 caracteres et REFUSE l'envoi au-dela. Faire
// echouer la photo pour un texte trop long punirait l'image a la place du texte.
{
  const { conn, envois, imageStore } = monter();
  const ref = imageStore.poser({ data: PNG.toString("base64"), media_type: "image/png", size: PNG.length });
  const long = "x".repeat(1500);
  await conn.deliverOut(enveloppe({ text: long, image: { ref } }));
  const photo = envois.find((e) => e.methode === "sendPhoto");
  assert.ok(photo, "la photo part");
  assert.equal(photo.caption.length, 1024, "la legende est bornee au plafond de l'API");
  const suite = envois.find((e) => e.methode === "sendMessage");
  assert.ok(suite, "le reste du texte suit en message separe, il n'est pas perdu");
  assert.equal(photo.caption + suite.text, long, "aucun caractere perdu entre la legende et la suite");
  console.log("OK legende bornee : photo livree, texte complet conserve");
}

// --- Plafond de televersement : refus AVANT le reseau, avec la raison. ---
{
  const { TelegramApi } = await import("./src/telegram/api.mjs");
  let reseauTouche = false;
  const api = new TelegramApi("token-test", undefined, undefined, async () => { reseauTouche = true; return {}; });
  await assert.rejects(
    () => api.sendPhoto({ chatId: CHAT, bytes: Buffer.alloc(MAX_PHOTO_UPLOAD_BYTES + 1) }),
    /trop lourde/,
    "au-dela du plafond multipart, le refus est explicite"
  );
  assert.equal(reseauTouche, false, "le refus arrive AVANT la tentative reseau (pas de HTTP 413 opaque)");
  console.log("OK plafond 10 Mo : refuse avant le reseau, avec la raison");
}

console.log("\ntest-photo-sortante : TOUT VERT");
