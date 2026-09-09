// VECTEUR test-media-sortant-fil (ordre 2026-09-09-1956).
//
// Le connecteur EMET-il de quoi peupler le fil de Berlioz quand un agent envoie
// un media ? Et surtout : emet-il de quoi montrer un ECHEC ?
//
// LE VRAI SUJET EST L'ECHEC. Afficher une vignette est le confort demande ;
// rendre un refus VISIBLE est ce qui manquait vraiment. Avant ce lot, un envoi
// refuse (destination interdite, fichier introuvable, trop lourd) ne vivait que
// dans sent.jsonl - personne ne le voyait. Et si la bulle etait posee APRES les
// verrous, elle raterait exactement les cas qu'on veut voir.
//
// LA PROPRIETE QUI NE DOIT JAMAIS CEDER : aucune bulle ne dit "sent" avant que
// l'API ait confirme. La discipline D2 portee a l'ecran - le 09/09 la trace
// disait "sent" pour une photo jamais recue, on ne rouvre pas ce defaut sur une
// autre surface.
//
// FALSIFICATION : ROSTER_SABOTAGE=media-sortant-invisible coupe l'emission ->
// ce vecteur DOIT rougir.
//
// Usage : node sidecar/test-media-sortant-fil.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TelegramConnector } from "./src/telegram/connector.mjs";
import { creerMagasinImages } from "./src/image-store.mjs";

const CHAT = 4242;

function monter() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "media-fil-"));
  fs.writeFileSync(path.join(dir, "allowlist.json"),
    JSON.stringify({ chats: { [String(CHAT)]: { paired_at: "2026-01-01" } }, pending: {} }));
  fs.writeFileSync(path.join(dir, "connector.json"),
    JSON.stringify({ slug: "tg:test1", agent: "jarvis", emoji_vu: "x" }));
  const evts = [];
  const api = {
    hash: "H",
    sendMessage: async () => ({ message_id: 1 }),
    sendPhoto: async () => ({ message_id: 2 }),
    sendDocument: async () => ({ message_id: 3 }),
    setMessageReaction: async () => {},
  };
  const conn = new TelegramConnector({
    dir, slug: "tg:test1", agent: "jarvis", api,
    bus: { publish: (e) => e.id, ack: () => {} },
    emit: (evt, params) => evts.push({ evt, params }),
    imageStore: creerMagasinImages(),
  });
  const sortants = () => evts.filter((e) => e.evt.startsWith("chat.outbound"));
  return { conn, evts, sortants, dir };
}

let n = 0;
const env = (payload) => ({
  id: `m-${++n}`, ts: new Date().toISOString(), from: "jarvis", to: "tg:test1",
  type: "info", reply_to: null, payload: { chat_id: CHAT, ...payload },
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "f-"));
const ecrire = (nom, c) => { const p = path.join(tmp, nom); fs.writeFileSync(p, c); return p; };

// --- CONTROLE POSITIF : un texte seul n'emet RIEN. ---
//
// En premier. Le texte d'un agent est deja dans le fil par son tour : une bulle
// de plus l'y ferait apparaitre DEUX fois. Si ce bloc echouait, tous les
// comptages d'evenements qui suivent seraient decales.
{
  const { conn, sortants } = monter();
  await conn.deliverOut(env({ text: "juste une reponse" }));
  assert.equal(sortants().length, 0, "un texte seul n'emet aucun evenement de media");
  console.log("OK controle positif : le texte n'emet rien (pas de doublon avec chat.stream)");
}

// --- SUCCES : pending PUIS sent, dans cet ordre, avec la vignette. ---
{
  const { conn, sortants } = monter();
  const ref = conn.imageStore.poser({ data: Buffer.from("PNG").toString("base64"), media_type: "image/png", size: 3 });
  const e = env({ text: "capture", image: { ref } });
  await conn.deliverOut(e);

  const s = sortants();
  assert.equal(s.length, 2, `deux evenements attendus (pose + issue), recu ${s.length}`);
  assert.equal(s[0].evt, "chat.outbound", "le premier POSE la bulle");
  assert.equal(s[0].params.kind, "photo");
  assert.equal(s[0].params.key, e.id, "la cle est l'ID D'ENVELOPPE (la meme que sent.jsonl)");
  assert.equal(s[0].params.dataUri, undefined, "AUCUNE vignette a la pose : rien n'est encore parti");

  assert.equal(s[1].evt, "chat.outbound.update", "le second porte l'ISSUE");
  assert.equal(s[1].params.state, "sent");
  assert.match(s[1].params.dataUri ?? "", /^data:image\/png;base64,/, "la vignette arrive avec la confirmation");
  assert.equal(s[1].params.key, e.id, "meme cle : l'issue rejoint SA bulle");
  console.log("OK image : pose sans vignette, puis 'sent' AVEC la vignette");
}

// --- SUCCES document : chip nom + taille, JAMAIS le contenu. ---
{
  const { conn, sortants } = monter();
  const p = ecrire("rapport.pdf", "x".repeat(4096));
  await conn.deliverOut(env({ text: "le rapport", document: { path: p } }));

  const [pose, issue] = sortants();
  assert.equal(pose.params.kind, "document");
  assert.equal(pose.params.nom, "rapport.pdf", "le nom est connu DES la pose");
  assert.equal(issue.params.state, "sent");
  assert.equal(issue.params.taille, 4096, "la taille remonte pour le chip");
  assert.equal(issue.params.dataUri, undefined,
    "un document ne traverse JAMAIS vers l'ecran : il peut peser 50 Mo");
  console.log("OK document : chip nom + taille, contenu jamais transmis a l'ecran");
}

// --- LE POINT DU LOT : chaque refus produit un ECHEC VISIBLE, nomme. ---
{
  const gros = path.join(tmp, "gros.bin");
  const fd = fs.openSync(gros, "w"); fs.ftruncateSync(fd, 51 * 1024 * 1024); fs.closeSync(fd);

  const cas = [
    ["destination interdite", { chat_id: 999000111, document: { path: ecrire("a.txt", "a") } }, /pas appaire/],
    ["fichier introuvable",   { document: { path: path.join(tmp, "absent.pdf") } },             /introuvable/],
    ["fichier trop lourd",    { document: { path: gros } },                                     /trop lourd/],
    ["payload ambigu",        { document: { path: ecrire("b.txt", "b") }, image: { ref: "img:z" } }, /ambigu/],
    ["ref d'image morte",     { image: { ref: "img:cadavre" } },                                /inconnue ou expiree/],
  ];

  for (const [label, payload, motif] of cas) {
    const { conn, sortants } = monter();
    const e = env({ text: "tentative", ...payload });
    await conn.deliverOut(e).catch(() => {});

    const s = sortants();
    assert.equal(s.length, 2, `${label} : la bulle est posee PUIS close (recu ${s.length})`);
    assert.equal(s[0].evt, "chat.outbound", `${label} : la bulle existe MEME pour un envoi refuse`);
    assert.equal(s[1].params.state, "error", `${label} : l'issue est un echec`);
    assert.match(s[1].params.erreur ?? "", motif, `${label} : l'echec porte SA raison a l'ecran`);
    assert.notEqual(s[1].params.state, "sent", `${label} : jamais 'sent' sur un envoi qui n'a pas eu lieu`);
    assert.equal(s[1].params.dataUri, undefined, `${label} : aucune vignette sur un echec`);
  }
  console.log("OK 5 refus : bulle posee, echec NOMME a l'ecran, jamais de 'sent' menteur");
}

// --- Aucune bulle ne reste en attente pour toujours. ---
//
// Un troisieme etat muet - ni succes, ni echec - serait un ecran qui ne finit
// jamais de dire ce qu'il a fait. Toute pose doit avoir SON issue.
{
  const { conn, sortants } = monter();
  await conn.deliverOut(env({ text: "x", document: { path: path.join(tmp, "rien.pdf") } })).catch(() => {});
  await conn.deliverOut(env({ text: "y", document: { path: ecrire("ok.md", "# ok") } }));

  const poses = sortants().filter((e) => e.evt === "chat.outbound");
  const issues = sortants().filter((e) => e.evt === "chat.outbound.update");
  assert.equal(poses.length, issues.length, "autant d'issues que de poses : aucune bulle orpheline");
  for (const p of poses) {
    assert.ok(issues.some((i) => i.params.key === p.params.key), `la pose ${p.params.key} a recu son issue`);
  }
  console.log("OK aucune bulle laissee en attente : chaque pose a son issue");
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log("\ntest-media-sortant-fil : TOUT VERT");
