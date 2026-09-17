// Trafic agent->agent dans le fil (Lot 7). Le trafic inter-agents (bus.message)
// n'a plus de bande séparée : chaque échange apparaît en bulle "peer" DISTINCTE
// dans le fil des DEUX agents concernés (émission chez l'émetteur, réception
// chez le destinataire), avec le nom du pair. Logique PURE, node-testable.
//
// GARANTIE (règle 9) : une bulle "peer" n'existe QUE sur un vrai bus.message
// capté, entre deux agents CONNUS. Le levier trafic-non-capte (injecté ici via
// { sabote: true }, uiSabotaged étant localStorage-only) fait cesser la capture
// -> aucune bulle malgré un vrai échange. Un fil qui montrerait du trafic sans
// event, ou qui n'en montrerait pas quand il y en a, est le faux-vert interdit.

import { test } from "node:test";
import assert from "node:assert/strict";
import { bulleTrafic, capterTrafic } from "./trafic-fil.mjs";

const AGENTS = { claudette: { name: "Claudette" }, jarvis: { name: "Jarvis" } };
const ENV = {
  id: "m1",
  ts: "2026-08-26T06:00:00.000Z",
  from: "claudette",
  to: "jarvis",
  type: "order-ack",
};

// ---- bulleTrafic : forme de la bulle ----

test("bulleTrafic : role peer, sans payload le corps reste vide (aucune fabrication), key = env.id", () => {
  const b = bulleTrafic(ENV, "emission", "Claudette", "Jarvis"); // ENV n'a pas de payload
  assert.equal(b.role, "peer");
  // `text` (champ ChatMessage) reste vide : le corps de l'échange peer vit dans
  // peer.texte / peer.image, pas parce que le bus n'en porterait pas.
  assert.equal(b.text, "");
  assert.equal(b.done, true);
  assert.equal(b.at, ENV.ts);
  assert.equal(b.key, ENV.id); // dédup at-least-once
  // Sans payload : texte vide, et AUCUNE clé image (on n'invente aucun corps).
  assert.deepEqual(b.peer, {
    from: "claudette",
    to: "jarvis",
    fromNom: "Claudette",
    toNom: "Jarvis",
    direction: "emission",
    type: "order-ack",
    texte: "",
  });
});

// ---- capterTrafic : les deux sens ----

test("un vrai bus.message -> bulle ÉMISSION chez from ET RÉCEPTION chez to", () => {
  const next = capterTrafic({}, AGENTS, ENV);
  assert.equal(next.claudette.length, 1);
  assert.equal(next.jarvis.length, 1);

  const emise = next.claudette[0];
  assert.equal(emise.role, "peer");
  assert.equal(emise.peer.direction, "emission");
  assert.equal(emise.peer.fromNom, "Claudette");
  assert.equal(emise.peer.toNom, "Jarvis");
  assert.equal(emise.peer.type, "order-ack");
  assert.equal(emise.at, ENV.ts);

  const recue = next.jarvis[0];
  assert.equal(recue.role, "peer");
  assert.equal(recue.peer.direction, "reception");
  assert.equal(recue.peer.fromNom, "Claudette");
  assert.equal(recue.peer.toNom, "Jarvis");
});

test("les messages existants d'un agent sont préservés (on APPEND, on ne remplace pas)", () => {
  const userMsg = { role: "user", text: "salut", done: true, at: "2026-08-26T05:59:00.000Z" };
  const next = capterTrafic({ claudette: [userMsg] }, AGENTS, ENV);
  assert.equal(next.claudette.length, 2);
  assert.deepEqual(next.claudette[0], userMsg); // intact, en tête
  assert.equal(next.claudette[1].role, "peer");
  assert.equal(next.jarvis.length, 1);
});

test("dédup sur env.id : re-livraison (bus at-least-once) -> pas de doublon, MÊME référence", () => {
  const un = capterTrafic({}, AGENTS, ENV);
  const deux = capterTrafic(un, AGENTS, ENV);
  assert.equal(deux, un); // rien n'a bougé : même référence
  assert.equal(deux.claudette.length, 1);
  assert.equal(deux.jarvis.length, 1);
});

test("deux échanges distincts s'accumulent dans l'ordre", () => {
  const env2 = { id: "m2", ts: "2026-08-26T06:01:00.000Z", from: "jarvis", to: "claudette", type: "merge-approval" };
  const next = capterTrafic(capterTrafic({}, AGENTS, ENV), AGENTS, env2);
  // claudette : a émis m1 puis reçu m2
  assert.deepEqual(next.claudette.map((m) => m.key), ["m1", "m2"]);
  assert.deepEqual(next.claudette.map((m) => m.peer.direction), ["emission", "reception"]);
  // jarvis : a reçu m1 puis émis m2
  assert.deepEqual(next.jarvis.map((m) => m.key), ["m1", "m2"]);
  assert.deepEqual(next.jarvis.map((m) => m.peer.direction), ["reception", "emission"]);
});

// ---- garde : from/to doivent être des agents connus ----

test("garde : `from` inconnu (connecteur/humain) -> aucune bulle, MÊME référence", () => {
  const vide = {};
  const next = capterTrafic(vide, AGENTS, { ...ENV, from: "tg:telegram" });
  assert.equal(next, vide); // pas de capture, la Conversation a déjà cette surface
});

test("garde : `to` inconnu -> aucune bulle, MÊME référence", () => {
  const vide = {};
  const next = capterTrafic(vide, AGENTS, { ...ENV, to: "hub" });
  assert.equal(next, vide);
});

test("nom dénormalisé : agent sans `name` -> repli sur le slug, jamais un vide muet", () => {
  const agents = { claudette: {}, jarvis: { name: "Jarvis" } };
  const next = capterTrafic({}, agents, ENV);
  assert.equal(next.claudette[0].peer.fromNom, "claudette"); // repli slug, pas ""
  assert.equal(next.claudette[0].peer.toNom, "Jarvis");
});

// ---- formes dégénérées (règle 9 : une preuve sur zéro ne passe pas) ----

test("enveloppe absente -> aucune bulle, MÊME référence", () => {
  const vide = {};
  assert.equal(capterTrafic(vide, AGENTS, null), vide);
  assert.equal(capterTrafic(vide, AGENTS, undefined), vide);
});

test("aucun agent connu -> aucune bulle, MÊME référence", () => {
  const vide = {};
  assert.equal(capterTrafic(vide, {}, ENV), vide);
});

// ---- FALSIFICATION règle 9 : le levier trafic-non-capte ----

test("FALSIFICATION trafic-non-capte : sous levier, AUCUNE bulle malgré un vrai échange", () => {
  const vide = {};
  const honnete = capterTrafic(vide, AGENTS, ENV);
  const sabote = capterTrafic(vide, AGENTS, ENV, { sabote: true });

  // Honnête : l'échange RÉEL apparaît dans les deux fils.
  assert.equal(honnete.claudette.length, 1);
  assert.equal(honnete.jarvis.length, 1);

  // Saboté : le reducer cesse de capter -> rien, même référence que l'entrée.
  // C'est le faux-vert que le vecteur doit voir : un fil vide alors que des
  // agents se sont écrit. Si capterTrafic captait quand même sous levier, la
  // garantie "le fil ne montre QUE du trafic réellement capté" ne prouverait
  // rien.
  assert.equal(sabote, vide);
});

// ---- CORPS DU PAYLOAD (refonte chat, lot A) : la bulle porte le contenu ----
//
// Mesure du 2026-09-17 (gate refalsification, order 2026-09-17-1027) : bus.mjs
// ENVELOPE_KEYS inclut `payload` (transite verbatim, supervisor.mjs:438 écrit
// l'envelope complet, useRoster.ts:398 la passe entière). La forme réelle à la
// source (agent-input.mjs:80) : payload = { text, image?: { ref } }. La bulle
// projette donc ce corps ; les OCTETS d'image ne transitent jamais par le
// payload (voie __vision serveur), côté front une image = un indicateur par ref.

test("bulleTrafic : payload.text est porté dans peer.texte (prose de l'échange)", () => {
  const env = { ...ENV, payload: { text: "coucou pair" } };
  const b = bulleTrafic(env, "emission", "Claudette", "Jarvis");
  assert.equal(b.peer.texte, "coucou pair");
});

test("bulleTrafic : payload.image {ref} porté dans peer.image (indicateur par ref, pas d'octets)", () => {
  const env = { ...ENV, payload: { text: "regarde", image: { ref: "img:abc" } } };
  const b = bulleTrafic(env, "emission", "Claudette", "Jarvis");
  assert.equal(b.peer.texte, "regarde");
  assert.deepEqual(b.peer.image, { ref: "img:abc" });
});

test("bulleTrafic : image rejetée à l'entrée -> peer.image {error}, jamais muet (règle 9)", () => {
  const env = { ...ENV, payload: { image: { error: "trop lourde", detail: "12 Mo" } } };
  const b = bulleTrafic(env, "emission", "Claudette", "Jarvis");
  assert.equal(b.peer.texte, ""); // pas de texte dans ce payload
  assert.deepEqual(b.peer.image, { error: "trop lourde", detail: "12 Mo" });
});

test("bulleTrafic : payload sans text ni image utilisables -> texte vide, aucune clé image", () => {
  const env = { ...ENV, payload: { order_id: "o-42" } }; // payload structuré, pas de prose
  const b = bulleTrafic(env, "emission", "Claudette", "Jarvis");
  assert.equal(b.peer.texte, "");
  assert.equal(b.peer.image, undefined);
});

// ---- DIFFUSION to:"*" : bulle émission chez l'émetteur seul (décision Jarvis) ----

test("diffusion to:'*' : bulle émission chez l'émetteur seul, toNom 'tous', pas de fan-out", () => {
  const env = { id: "b1", ts: "2026-08-26T06:02:00.000Z", from: "claudette", to: "*", type: "info", payload: { text: "à tous" } };
  const next = capterTrafic({}, AGENTS, env);
  assert.equal(next.claudette.length, 1);
  assert.equal(next.claudette[0].peer.direction, "emission");
  assert.equal(next.claudette[0].peer.toNom, "tous"); // "*" n'est pas un agent résolvable
  assert.equal(next.claudette[0].peer.to, "*");
  assert.equal(next.claudette[0].peer.texte, "à tous");
  // PAS de fan-out : aucun autre fil n'est touché.
  assert.equal(next.jarvis, undefined);
});

test("garde : to connecteur (tg:*) toujours droppé, jamais confondu avec la diffusion '*'", () => {
  const vide = {};
  const next = capterTrafic(vide, AGENTS, { ...ENV, to: "tg:telegram" });
  assert.equal(next, vide); // to non-agent et non-"*" -> aucune bulle
});

// ---- FALSIFICATION règle 9 : le levier trafic-corps-vide ----

test("FALSIFICATION trafic-corps-vide : sous levier, la bulle perd son corps malgré un payload réel", () => {
  const env = { ...ENV, payload: { text: "message réel", image: { ref: "img:x" } } };
  const honnete = capterTrafic({}, AGENTS, env);
  const sabote = capterTrafic({}, AGENTS, env, { saboteCorps: true });

  // Honnête : le corps est projeté dans la bulle.
  assert.equal(honnete.claudette[0].peer.texte, "message réel");
  assert.deepEqual(honnete.claudette[0].peer.image, { ref: "img:x" });

  // Saboté : corps vidé malgré un vrai payload -> c'est le faux-vert que le
  // vecteur "l'inter-agent affiche son contenu" doit voir. Sans ce levier,
  // "la bulle porte le corps du payload" ne serait gardé par rien.
  assert.equal(sabote.claudette[0].peer.texte, "");
  assert.equal(sabote.claudette[0].peer.image, undefined);
});
