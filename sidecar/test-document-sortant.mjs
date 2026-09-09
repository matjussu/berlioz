// VECTEUR test-document-sortant (Partie A, ordre 2026-09-09-1634).
//
// Un agent peut envoyer N'IMPORTE QUEL fichier a Matteo, par CHEMIN.
//
// POURQUOI LE CHEMIN EST ACCEPTABLE ICI, ALORS QU'IL A ETE REFUSE LE MATIN MEME
// pour les images : le matin, la destination etait libre - un chemin arbitraire
// valait exfiltration vers n'importe quel chat. Depuis, les trois verrous de
// `verrou-destination.mjs` + le controle de pairage bornent la destination au
// chat appaire de Matteo sur le connecteur de l'agent. C'est la fermeture de la
// destination qui rend l'ouverture du contenu supportable, et c'est pour ca que
// Matteo a impose l'ordre : verrou AVANT contenu, jamais l'inverse.
//
// Ce vecteur teste donc DEUX choses distinctes : que le fichier part vraiment
// (la capacite), et que chaque refus est NOMME (aucune livraison partielle
// muette, discipline D2).
//
// Usage : node sidecar/test-document-sortant.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TelegramConnector } from "./src/telegram/connector.mjs";
import { creerMagasinImages } from "./src/image-store.mjs";
import { MAX_DOCUMENT_UPLOAD_BYTES } from "./src/telegram/api.mjs";

const CHAT = 4242;

function monter() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "doc-sortant-"));
  fs.writeFileSync(path.join(dir, "allowlist.json"),
    JSON.stringify({ chats: { [String(CHAT)]: { paired_at: "2026-01-01" } }, pending: {} }));
  fs.writeFileSync(path.join(dir, "connector.json"),
    JSON.stringify({ slug: "tg:test1", agent: "jarvis", emoji_vu: "x" }));
  const envois = [];
  const api = {
    hash: "H",
    sendMessage: async (a) => (envois.push({ m: "sendMessage", ...a }), { message_id: 1 }),
    sendPhoto: async (a) => (envois.push({ m: "sendPhoto", ...a }), { message_id: 2 }),
    sendDocument: async (a) => (envois.push({ m: "sendDocument", ...a }), { message_id: 3 }),
    setMessageReaction: async () => {},
  };
  const conn = new TelegramConnector({
    dir, slug: "tg:test1", agent: "jarvis", api,
    bus: { publish: (e) => e.id, ack: () => {} }, emit: () => {},
    imageStore: creerMagasinImages(),
  });
  const traces = () =>
    fs.existsSync(path.join(dir, "sent.jsonl"))
      ? fs.readFileSync(path.join(dir, "sent.jsonl"), "utf8").split("\n").filter(Boolean).map(JSON.parse)
      : [];
  return { conn, envois, traces, dir };
}

let n = 0;
const env = (payload) => ({
  id: `d-${++n}`, ts: new Date().toISOString(), from: "jarvis", to: "tg:test1",
  type: "info", reply_to: null, payload: { chat_id: CHAT, ...payload },
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fichiers-"));
const ecrire = (nom, contenu) => {
  const p = path.join(tmp, nom);
  fs.writeFileSync(p, contenu);
  return p;
};

// --- LA CAPACITE : un fichier quelconque part vraiment. ---
{
  const { conn, envois } = monter();
  const p = ecrire("rapport.pdf", Buffer.from("%PDF-1.7 contenu"));
  await conn.deliverOut(env({ text: "Le rapport demande.", document: { path: p } }));

  const d = envois.find((e) => e.m === "sendDocument");
  assert.ok(d, `un document doit partir en sendDocument (parti : ${JSON.stringify(envois.map((e) => e.m))})`);
  assert.ok(d.bytes.equals(fs.readFileSync(p)), "ce sont les OCTETS du fichier, non tronques");
  assert.equal(d.filename, "rapport.pdf", "le nom du fichier suit");
  assert.equal(d.mimeType, "application/pdf", "le type MIME est deduit de l'extension");
  assert.equal(d.caption, "Le rapport demande.", "le texte devient la legende");
  console.log("OK un PDF part en document, octets et nom intacts");
}

// --- Tous types, y compris inconnu : rien n'est refuse pour son extension. ---
{
  const cas = [
    ["notes.md", "text/markdown"],
    ["script.py", "text/x-python"],
    ["archive.zip", "application/zip"],
    ["capture.png", "image/png"],
    ["truc.machin-inconnu", "application/octet-stream"],
  ];
  for (const [nom, mimeAttendu] of cas) {
    const { conn, envois } = monter();
    await conn.deliverOut(env({ text: "x", document: { path: ecrire(nom, "contenu " + nom) } }));
    const d = envois.find((e) => e.m === "sendDocument");
    assert.ok(d, `${nom} doit partir`);
    assert.equal(d.mimeType, mimeAttendu, `${nom} -> ${mimeAttendu}`);
  }
  console.log("OK tous types (md, py, zip, png, extension inconnue) : aucun refus sur l'extension");
}

// --- Une image par CHEMIN part en document, pas en photo (pas de recompression). ---
{
  const { conn, envois } = monter();
  await conn.deliverOut(env({ text: "capture brute", document: { path: ecrire("ecran.png", "PNGDATA") } }));
  assert.ok(envois.some((e) => e.m === "sendDocument"), "un PNG par chemin part en DOCUMENT");
  assert.ok(!envois.some((e) => e.m === "sendPhoto"), "et surtout PAS en photo : pas de recompression");
  console.log("OK image par chemin : document, l'octet exact, pas une vignette");
}

// --- `nom` renomme a l'affichage sans toucher au contenu. ---
{
  const { conn, envois } = monter();
  const p = ecrire("tmp-a8f3.md", "# vrai contenu");
  await conn.deliverOut(env({ text: "x", document: { path: p, nom: "Rapport du 9 septembre.md" } }));
  const d = envois.find((e) => e.m === "sendDocument");
  assert.equal(d.filename, "Rapport du 9 septembre.md", "le nom affiche est celui demande");
  assert.ok(d.bytes.equals(fs.readFileSync(p)), "le contenu reste celui du fichier");
  console.log("OK `nom` renomme a l'affichage, le contenu ne bouge pas");
}

// --- LES REFUS : chacun NOMME, aucun envoi partiel, aucune trace 'sent'. ---
{
  const cas = [
    ["fichier absent", { document: { path: path.join(tmp, "jamais-cree.pdf") } }, /introuvable/],
    ["dossier au lieu d'un fichier", { document: { path: tmp } }, /pas un fichier ordinaire/],
    ["fichier vide", { document: { path: ecrire("vide.txt", "") } }, /vide/],
    ["path manquant", { document: {} }, /sans `path`/],
    ["document ET image ensemble", { document: { path: ecrire("x.txt", "a") }, image: { ref: "img:z" } }, /ambigu/],
  ];
  for (const [label, payload, motif] of cas) {
    const { conn, envois, traces } = monter();
    const e = env({ text: "tentative", ...payload });
    const err = await conn.deliverOut(e).then(() => null, (x) => x);
    assert.ok(err, `${label} : doit echouer`);
    assert.match(String(err.message), motif, `${label} : le refus NOMME la raison`);
    assert.equal(err.permanent, true, `${label} : refus permanent (pas de rejeu infini)`);
    assert.equal(envois.length, 0, `${label} : RIEN n'est parti`);
    assert.ok(!traces().some((t) => t.status === "sent"), `${label} : aucune trace 'sent' menteuse`);
  }
  console.log("OK 5 refus (absent, dossier, vide, sans path, ambigu) : nommes, permanents, rien envoye");
}

// --- Plafond 50 Mo : refuse AVANT toute lecture complete et avant le reseau. ---
{
  const { conn, envois } = monter();
  const gros = path.join(tmp, "gros.bin");
  // ftruncate cree un fichier creux : 51 Mo annonces sans 51 Mo ecrits sur disque.
  const fd = fs.openSync(gros, "w");
  fs.ftruncateSync(fd, MAX_DOCUMENT_UPLOAD_BYTES + 1);
  fs.closeSync(fd);

  const err = await conn.deliverOut(env({ text: "x", document: { path: gros } })).then(() => null, (x) => x);
  assert.ok(err, "un fichier au-dessus du plafond est refuse");
  assert.match(String(err.message), /trop lourd/, "le refus dit que c'est la taille");
  assert.match(String(err.message), /Rien n'a ete envoye/, "et dit explicitement que rien n'est parti");
  assert.equal(envois.length, 0, "aucun envoi");
  console.log("OK plafond 50 Mo : refuse sur la TAILLE ANNONCEE, sans charger le fichier ni toucher le reseau");
}

// --- La voie image.ref reste intacte (D2 non regresse). ---
{
  const { conn, envois } = monter();
  const store = creerMagasinImages();
  // magasin propre au connecteur monte : on repasse par le sien
  const ref = conn.imageStore.poser({ data: Buffer.from("PNG").toString("base64"), media_type: "image/png", size: 3 });
  await conn.deliverOut(env({ text: "capture", image: { ref } }));
  assert.ok(envois.some((e) => e.m === "sendPhoto"), "image.ref part TOUJOURS en sendPhoto (rendu en ligne)");
  assert.ok(!envois.some((e) => e.m === "sendDocument"), "et pas en document");
  console.log("OK la voie image.ref (poste_capture) est intacte : photo en ligne, D2 non regresse");
}

// --- LA JONCTION DES DEUX PARTIES : un fichier vers un chat NON appaire est
//     refuse AVANT meme d'etre lu. ---
//
// C'est le point ou la Partie A repose sur la Partie B. Si l'ordre des controles
// s'inversait un jour, le moteur lirait un fichier arbitraire pour une
// destination interdite - il ne l'enverrait pas, mais il l'aurait lu. On exige
// donc que le pairage tranche EN PREMIER, avant tout acces disque.
{
  const { conn, envois } = monter();
  const p = ecrire("secret.txt", "contenu sensible");
  let lu = false;
  const vrai = fs.readFileSync;
  fs.readFileSync = (f, ...r) => { if (String(f) === p) lu = true; return vrai(f, ...r); };
  try {
    const e = {
      id: "jonction", ts: new Date().toISOString(), from: "jarvis", to: "tg:test1",
      type: "info", reply_to: null,
      payload: { chat_id: 999000111, text: "x", document: { path: p } },
    };
    const err = await conn.deliverOut(e).then(() => null, (x) => x);
    assert.ok(err, "refuse");
    assert.match(String(err.message), /pas appaire/, "c'est le PAIRAGE qui refuse, pas le fichier");
    assert.equal(envois.length, 0, "rien n'est parti");
    assert.equal(lu, false, "le fichier n'a meme pas ete LU : le verrou tranche avant l'acces disque");
  } finally {
    fs.readFileSync = vrai;
  }
  console.log("OK jonction A/B : destination interdite -> refus AVANT toute lecture du fichier");
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log("\ntest-document-sortant : TOUT VERT");
