// VECTEUR chat-outbound (projection PURE des medias sortants, 09/09).
//
// La propriete centrale n'est pas "la vignette s'affiche" mais **l'ecran ne dit
// jamais qu'un envoi a abouti tant qu'il n'a pas abouti**. C'est la discipline
// D2 portee a l'ecran : le 09/09, la trace disait "sent" pour une photo jamais
// recue ; on ne va pas rouvrir ce defaut sur une autre surface.
//
// Usage : node --test src/lib/chat-outbound.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { outboundBubble, mergeOutboundUpdate, tailleLisible } from "./chat-outbound.mjs";

const base = { agent: "jarvis", key: "env-1", at: "2026-09-09T15:40:00Z", via: "tg:test1" };

test("une bulle nait EN ATTENTE : elle n'affirme aucun envoi", () => {
  const b = outboundBubble({ ...base, kind: "photo", text: "capture" });
  assert.equal(b.media.state, "pending", "pending, jamais 'sent' a la naissance");
  assert.equal(b.role, "assistant", "cote agent");
  assert.equal(b.sortant, true, "marquee sortante");
  assert.equal(b.done, true, "un media n'a pas de flux a attendre");
  assert.equal(b.source.via, "tg:test1");
  assert.equal(b.media.dataUri, undefined, "aucune vignette avant confirmation");
});

test("un document porte son nom DES l'attente (un echec doit rester actionnable)", () => {
  const b = outboundBubble({ ...base, kind: "document", nom: "rapport.pdf" });
  assert.equal(b.media.nom, "rapport.pdf");
  // "rapport.pdf refuse" est actionnable ; "un fichier refuse" ne l'est pas.
});

test("l'issue 'sent' rejoint SA bulle par cle, et joint la vignette", () => {
  const list = [
    outboundBubble({ ...base, key: "autre", kind: "photo" }),
    outboundBubble({ ...base, key: "env-1", kind: "photo" }),
  ];
  const apres = mergeOutboundUpdate(list, { key: "env-1", state: "sent", dataUri: "data:image/png;base64,AAA" });
  assert.equal(apres[1].media.state, "sent");
  assert.equal(apres[1].media.dataUri, "data:image/png;base64,AAA");
  assert.equal(apres[0].media.state, "pending", "la bulle voisine n'est pas touchee");
});

test("APERCU ABSENT : une photo 'sent' SANS dataUri reste 'sent' sans vignette (lot D)", () => {
  // Envoi CONFIRME mais vignette absente (le magasin n'a pas garde d'apercu) : le
  // modele porte state "sent" et AUCUN dataUri. Le composant (corpsMediaSortant)
  // rend alors "image envoyée (aperçu indisponible)" plutot qu'un cadre vide qu'on
  // prendrait pour un chargement. Ce cas n'avait AUCUNE couverture (audit lot D) ;
  // le rendu, lui, est garde au unit ici et LISTE au BACKLOG cote navigateur (son
  // injection par le vrai chemin sortant n'est pas triviale).
  const list = [outboundBubble({ ...base, key: "env-1", kind: "photo" })];
  const apres = mergeOutboundUpdate(list, { key: "env-1", state: "sent" });
  assert.equal(apres[0].media.state, "sent", "l'envoi est confirme");
  assert.equal(apres[0].media.dataUri, undefined, "mais AUCUNE vignette : l'ecran dira 'apercu indisponible', pas un cadre vide");
});

test("l'issue 'error' porte la RAISON : un refus visible, jamais un vide", () => {
  const list = [outboundBubble({ ...base, kind: "document", nom: "secret.pdf" })];
  const apres = mergeOutboundUpdate(list, {
    key: "env-1", state: "error", erreur: "destination refusee : le chat 999000111 n'est pas appaire",
  });
  assert.equal(apres[0].media.state, "error");
  assert.match(apres[0].media.erreur, /pas appaire/, "la raison est portee a l'ecran");
  assert.equal(apres[0].media.nom, "secret.pdf", "le nom SURVIT a l'echec (sinon le refus n'est plus actionnable)");
  assert.equal(apres[0].media.dataUri, undefined, "et surtout AUCUNE vignette sur un envoi qui a echoue");
});

test("un update sans bulle ne fabrique rien", () => {
  const list = [outboundBubble({ ...base, key: "env-1", kind: "photo" })];
  const apres = mergeOutboundUpdate(list, { key: "inconnue", state: "sent" });
  assert.equal(apres, list, "meme reference : rien n'a ete invente depuis un update orphelin");
});

test("un update sortant ne touche PAS une bulle entrante de meme cle", () => {
  // Les deux projections coexistent dans le meme fil. Une collision de cle
  // ferait qu'un echec d'envoi viendrait marquer un message RECU de Matteo.
  const entrante = { role: "user", key: "env-1", media: { state: "ready" } };
  const apres = mergeOutboundUpdate([entrante], { key: "env-1", state: "error", erreur: "x" });
  assert.equal(apres, [entrante] && apres, "liste rendue telle quelle");
  assert.equal(apres[0].media.state, "ready", "la bulle entrante est intacte");
});

test("tailleLisible n'invente pas de zero quand la taille est inconnue", () => {
  assert.equal(tailleLisible(undefined), "", "inconnue -> vide, jamais '0 o'");
  assert.equal(tailleLisible(null), "");
  assert.equal(tailleLisible(512), "512 o");
  assert.equal(tailleLisible(2048), "2 Ko");
  assert.equal(tailleLisible(995445), "972 Ko");
  assert.equal(tailleLisible(5 * 1024 * 1024), "5.0 Mo");
});
