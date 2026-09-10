// VECTEUR UNITAIRE : la consigne posee par le moteur (C6, 10/09).
//
// CE QU'IL JUGE : la PROJECTION, c'est-a-dire ce que la bulle MONTRE et ce
// qu'elle GARDE. Ce qu'il ne juge pas : que le moteur emette bien l'evenement
// (c'est chatSend, falsifie par `consigne-sans-bulle` / `consigne-aussi-sur-
// saisie`, mesure par sidecar/test-consigne-fil.mjs), ni que l'ecran la rende
// (verify/intendance-partielle.verif.mjs, sur le DOM). Trois etages, trois
// temoins - un seul aurait laisse croire que la chaine entiere est gardee.
//
// LA PROPRIETE A CHANGE LE 10/09 (arbitrage Matteo, option B), et ce fichier
// avec elle : elle n'est plus "la bulle montre la consigne" mais "la bulle
// montre un RESUME COURT, garde l'INTEGRALE consultable, et dit d'ou elle
// vient". Les trois se cassent separement, donc les trois ont leur levier.
//
// LE LEVIER VIT LA OU LE CODE S'EXECUTE. chat-consigne.mjs est PUR : il ne lit
// ni ROSTER_SABOTAGE (moteur) ni localStorage (webview), l'appelant lit son
// levier et l'INJECTE. Ce vecteur fait donc ce que fait le reducer, avec la
// meme signature, au meme endroit (cf `feedback_vector_branching_on_its_own_lever` :
// un levier lu par le test au lieu du point d'appel rend vert des deux cotes).
//
//   ROSTER_SABOTAGE=consigne-pave-verbatim   -> B1, B2 ROUGISSENT
//   ROSTER_SABOTAGE=consigne-repli-absent    -> B2 ROUGIT
//   ROSTER_SABOTAGE=consigne-sans-provenance -> P1, P2, P3 ROUGISSENT
//   (sans levier : tout vert)

import { test } from "node:test";
import assert from "node:assert/strict";
import { consigneBubble, libelleOrigine, ORIGINES_CONNUES } from "./chat-consigne.mjs";

const actifs = new Set((process.env.ROSTER_SABOTAGE ?? "").split(",").map((s) => s.trim()));
/** Injectes comme le reducer le fait depuis uiSabotaged(). */
const leviers = {
  sansProvenance: actifs.has("consigne-sans-provenance"),
  paveVerbatim: actifs.has("consigne-pave-verbatim"),
  repliAbsent: actifs.has("consigne-repli-absent"),
};

// La VRAIE forme des deux champs : un prompt multi-lignes, et le resume que le
// moteur en donne. Une entree inventee courte ferait passer B1 sans rien dire
// (cf `feedback_test_inventing_its_own_input`).
const INTEGRALE = [
  "Importe le projet situe dans /tmp/atelier.",
  "",
  "Explore avec Glob (par exemple /tmp/atelier/**/*.md), Grep et Read. N'utilise PAS Bash :",
  "il est gate et suspendrait ton tour jusqu'a une approbation humaine.",
].join("\n");
const COURT = "Importer le projet /tmp/atelier";
const AT = "2026-09-10T08:12:00.000Z";
const poser = (extra = {}) =>
  consigneBubble(
    { agent: "intendance", text: INTEGRALE, libelle: COURT, origine: "intendance", at: AT, ...extra },
    leviers,
  );

test("F1: la bulle est du cote de qui DEMANDE, et elle est complete a la pose", () => {
  const b = poser();
  // `role: "user"` n'est pas cosmetique : c'est lui qui range la bulle a droite
  // ET qui rend le tour datable (debutTourValide cherche le dernier message user
  // pour mesurer la duree du tour ; sans bulle il rendait null).
  assert.equal(b.role, "user");
  assert.equal(b.at, AT);
  // `done` : une consigne n'est pas un flux. Une bulle non-done serait fusionnee
  // par le case chat.stream comme un tour d'assistant en cours.
  assert.equal(b.done, true);
  assert.equal(b.kind, "text");
});

test("B1: le corps de la bulle est le RESUME, pas le pave", () => {
  const b = poser();
  assert.equal(b.text, COURT);
  // Le controle qui compte : ce n'est pas seulement "text vaut le resume", c'est
  // que le pave n'est PAS ce qu'on lit en tete de fil. Sans lui, un jour ou
  // resume et integrale se ressembleraient, l'assertion passerait sans mesurer.
  assert.notEqual(b.text, INTEGRALE);
  assert.ok(!b.text.includes("\n"), "un resume de tete de fil tient sur une ligne");
});

test("B2: l'integrale reste CONSULTABLE - le fil ne se contente pas d'un resume", () => {
  // C'est ce qui distingue un resume honnete d'un ecran qui parle a la place du
  // moteur. Le corps se lit ; l'integrale fait foi.
  const b = poser();
  assert.equal(b.consigne, INTEGRALE);
});

test("B3: pas de resume = on retombe sur l'integrale, jamais sur du vide", () => {
  // Une origine future qui n'aurait pas de libelle ne doit pas produire une
  // bulle muette : ce serait un troisieme etat que personne n'a demande.
  const b = poser({ libelle: null });
  assert.equal(b.text, INTEGRALE);
  // Et pas de depli : il rejouerait le corps de la bulle.
  assert.equal(b.consigne, undefined);
});

test("B4: un resume EGAL a l'integrale n'ouvre pas un depli redondant", () => {
  const b = poser({ text: COURT, libelle: COURT });
  assert.equal(b.text, COURT);
  assert.equal(b.consigne, undefined);
});

test("F2: un texte absent donne une bulle VIDE, jamais undefined", () => {
  // Une bulle dont `text` serait undefined casserait le rendu (whitespace-pre-wrap
  // sur undefined) au lieu de montrer une consigne vide - un defaut qui ne se
  // verrait qu'en production, sur le seul cas ou le moteur emet sans texte.
  const b = consigneBubble({ agent: "intendance", origine: "intendance", at: AT }, leviers);
  assert.equal(b.text, "");
});

test("P1: la provenance est PORTEE - la bulle ne s'attribue pas a Matteo", () => {
  const b = poser();
  assert.equal(b.source?.channel, "moteur");
  assert.equal(b.source?.via, "via l'intendance");
});

test("P2: une origine INCONNUE se rend quand meme - jamais une bulle muette", () => {
  // Doctrine « Non classe » : ce qu'on ne sait pas nommer reste visible. Une
  // origine inconnue qui retirerait la provenance ferait exactement le defaut
  // que ce module existe pour empecher, et seulement sur les cas neufs.
  const b = poser({ origine: "rituel-du-matin" });
  assert.equal(b.source?.via, "via le moteur");
});

test("P3: une origine ABSENTE se rend aussi", () => {
  const b = poser({ origine: undefined });
  assert.equal(b.source?.via, "via le moteur");
});

test("F3: le vocabulaire des origines est resolu par le module, pas par le rendu", () => {
  // Le composant affiche `source.via` TEL QUEL. Si le libelle etait resolu dans
  // le rendu, la meme table devrait vivre en double (bureau + tout autre
  // consommateur) et diverger au premier ajout - le defaut que liens-projet.mjs
  // a corrige le 10/09. On garde donc la table ici, et on le verifie.
  assert.equal(libelleOrigine("intendance"), ORIGINES_CONNUES.intendance);
  assert.equal(libelleOrigine("INTENDANCE"), ORIGINES_CONNUES.intendance);
  assert.equal(libelleOrigine(""), "via le moteur");
  assert.equal(libelleOrigine(null), "via le moteur");
});
