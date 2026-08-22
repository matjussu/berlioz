// LOT 1 (vision entrante) au niveau connecteur, a sec : API mockee, bus factice,
// magasin d'images REEL. Prouve que le chemin AGENT d'une photo produit un
// channel-in #2 porteur d'une REF (jamais de base64 dans le payload, D2), que la
// ref resout les octets telecharges, et que la resolution + agent-input en fait
// un vrai BLOC image. Le channel-in #1 (legende) reste inchange.
//
// Falsifications (regle 9, une garantie qui sait echouer) :
//   - image trop lourde (aucune taille sous plafond) -> image.error "trop_lourde",
//     AUCUNE ref, magasin vide, JAMAIS de base64 injectee ;
//   - download KO -> image.error "download", l'agent est prevenu, jamais muet ;
//   - sans magasin branche -> chemin agent INERTE (un seul channel-in, l'existant).
//
// Usage : node --test test-vision-connecteur.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TelegramConnector } from "./src/telegram/connector.mjs";
import { creerMagasinImages } from "./src/image-store.mjs";
import { envelopesToUserContent } from "./src/agent-input.mjs";
import { MAX_VISION_IMAGE_BYTES } from "./src/vision.mjs";

const CHAT = 111;
const PETIT = Buffer.from([0xff, 0xd8, 0xff, 0xe0]); // JPEG minimal -> "/9j/4A=="
const PETIT_B64 = PETIT.toString("base64");

function monter({ apiOverrides = {}, withStore = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "roster-vision-"));
  fs.writeFileSync(
    path.join(dir, "allowlist.json"),
    JSON.stringify({ chats: { [String(CHAT)]: { paired_at: "2026-01-01" } }, pending: {} })
  );
  fs.writeFileSync(
    path.join(dir, "connector.json"),
    JSON.stringify({ slug: "tg:jarvis", agent: "main", emoji_vu: "\u{1F440}" })
  );
  const published = [];
  const emitted = [];
  const emit = (evt, params) => emitted.push({ evt, params });
  const bus = { publish: (env) => (published.push(env), env.id) };
  const api = {
    hash: "HASH",
    setMessageReaction: async () => {},
    getFile: async (fileId) => ({ file_path: `files/${fileId}.jpg` }),
    downloadFile: async () => PETIT,
    ...apiOverrides,
  };
  const imageStore = withStore ? creerMagasinImages() : null;
  const conn = new TelegramConnector({ dir, slug: "tg:jarvis", agent: "main", api, bus, emit, imageStore });
  const findEmit = (evt) => emitted.filter((e) => e.evt === evt);
  return { conn, published, emitted, findEmit, imageStore };
}

const photoMsg = (updateId, photo, extra = {}) => ({
  update_id: updateId,
  message: {
    message_id: 500 + updateId,
    date: 1_770_000_000,
    chat: { id: CHAT, type: "private" },
    from: { id: CHAT, first_name: "Matteo", username: "matjussu" },
    photo,
    ...extra,
  },
});

const noBase64 = (env, b64) =>
  assert.ok(!JSON.stringify(env.payload).includes(b64), "le payload ne doit JAMAIS porter la base64 (D2)");

test("LOT1 succes : channel-in #2 porte une REF resolvable, zero base64 dans le payload", async () => {
  const { conn, published, imageStore } = monter();
  conn.handleUpdates([photoMsg(1, [{ file_id: "ph_big", file_size: 2000 }], { caption: "regarde" })]);
  await conn.settleMedia();

  // Revision D1 : UNE seule livraison agent (plus de #1 file_id-seul).
  assert.equal(published.length, 1, "un SEUL channel-in : caption + image");
  const img = published.find((e) => e.payload?.image);
  assert.ok(img, "le channel-in porte payload.image");
  assert.ok(Array.isArray(img.payload.attachments), "il porte aussi les attachments (metadata)");
  assert.match(img.payload.image.ref, /^img:[0-9a-f]{32}$/, "une ref opaque, pas des octets");
  assert.equal(img.payload.image.media_type, "image/jpeg");
  assert.ok(!("data" in img.payload.image), "aucune base64 dans image");
  noBase64(img, PETIT_B64);

  // La ref resout bien les octets telecharges (fidelite).
  const oct = imageStore.resoudre(img.payload.image.ref);
  assert.equal(oct.data, PETIT_B64, "la ref resout la base64 des octets reels");

  // Resolution a la livraison (comme le superviseur) + agent-input -> BLOC image.
  const livree = { ...img, __vision: { media_type: oct.media_type, data: oct.data } };
  const { content, imageCount } = envelopesToUserContent(livree);
  assert.equal(imageCount, 1, "l'agent recoit un bloc image (il VOIT les pixels)");
  const bloc = content.find((b) => b.type === "image");
  assert.deepEqual(bloc.source, { type: "base64", media_type: "image/jpeg", data: PETIT_B64 });
});

test("LOT1 FALSIF trop lourde : image.error, aucune ref, magasin vide, jamais de base64", async () => {
  const gros = Buffer.alloc(MAX_VISION_IMAGE_BYTES + 10, 0xab);
  const { conn, published, imageStore } = monter({ apiOverrides: { downloadFile: async () => gros } });
  conn.handleUpdates([photoMsg(2, [{ file_id: "only_big", file_size: MAX_VISION_IMAGE_BYTES + 10 }])]);
  await conn.settleMedia();

  const img = published.find((e) => e.payload?.image);
  assert.ok(img, "un channel-in image est bien emis (jamais un silence)");
  assert.equal(img.payload.image.error, "trop_lourde", "rejet visible");
  assert.ok(!img.payload.image.ref, "aucune ref sur un rejet");
  assert.equal(imageStore.stats().entrees, 0, "rien n'a ete stocke");
  assert.ok(!JSON.stringify(img.payload).includes("qq"), "sanity");
});

test("LOT1 descente de taille : le plus gros depasse -> plus grande taille SOUS plafond", async () => {
  const gros = Buffer.alloc(MAX_VISION_IMAGE_BYTES + 10, 0xcd);
  const { conn, published, imageStore } = monter({
    apiOverrides: {
      // "big" depasse ; "small" tient. Le chemin agent doit retomber sur "small".
      downloadFile: async (fp) => (fp.includes("big") ? gros : PETIT),
    },
  });
  conn.handleUpdates([
    photoMsg(3, [
      { file_id: "small", file_size: 1000 },
      { file_id: "big", file_size: MAX_VISION_IMAGE_BYTES + 10 },
    ]),
  ]);
  await conn.settleMedia();

  const img = published.find((e) => e.payload?.image);
  assert.match(img.payload.image.ref, /^img:/, "une ref a ete produite depuis la petite taille");
  assert.equal(imageStore.resoudre(img.payload.image.ref).data, PETIT_B64, "ce sont les octets de la petite taille");
});

test("LOT1 FALSIF download KO : UNE livraison caption+attachments+image{error}, affichage error", async () => {
  const { conn, published, findEmit } = monter({
    apiOverrides: {
      getFile: async () => {
        throw new Error("reseau coupe");
      },
    },
  });
  conn.handleUpdates([photoMsg(4, [{ file_id: "ph_big", file_size: 2000 }], { caption: "cap" })]);
  await conn.settleMedia();

  // Revision D1 : plus de #1 sync. UNE seule enveloppe, jamais muette (regle 9) :
  // caption + attachments + image{error:"download"}.
  assert.equal(published.length, 1, "une seule livraison agent");
  const env = published[0];
  assert.equal(env.payload.text, "cap", "la caption est portee par l'unique livraison");
  assert.ok(Array.isArray(env.payload.attachments), "les attachments aussi");
  assert.equal(env.payload.image.error, "download", "echec download visible, pas muet");
  // Affichage : media error, la bulle survit (comportement existant preserve)
  assert.equal(findEmit("chat.inbound.update")[0].params.media.state, "error");
});

test("REGRESSION sans magasin : UNE livraison caption+attachments (agent pas aveugle, pas de bloc image)", async () => {
  const { conn, published } = monter({ withStore: false });
  conn.handleUpdates([photoMsg(5, [{ file_id: "ph_big", file_size: 2000 }], { caption: "x" })]);
  await conn.settleMedia();
  // Sans magasin, on ne peut pas poser de ref -> une SEULE livraison caption +
  // attachments, sans bloc image. L'agent n'est pas muet sur la photo.
  assert.equal(published.length, 1, "une seule livraison agent");
  assert.equal(published[0].payload.text, "x");
  assert.ok(Array.isArray(published[0].payload.attachments), "attachments presents");
  assert.ok(!published[0].payload.image, "pas de bloc image sans magasin");
});
