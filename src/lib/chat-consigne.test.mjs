// VECTEUR UNITAIRE : la consigne posee par le moteur (C6, 10/09).
//
// CE QU'IL JUGE : la PROJECTION, c'est-a-dire la forme de la bulle et sa
// provenance. Ce qu'il ne juge pas : que le moteur emette bien l'evenement
// (c'est chatSend, falsifie par `consigne-sans-bulle` / `consigne-aussi-sur-
// saisie`, mesure par le vecteur intendance-partielle), ni que l'ecran la
// rende (meme vecteur, sur le DOM). Trois etages, trois temoins - un seul
// aurait laisse croire que la chaine entiere est gardee.
//
// LE LEVIER VIT LA OU LE CODE S'EXECUTE. chat-consigne.mjs est PUR : il ne lit
// ni ROSTER_SABOTAGE (moteur) ni localStorage (webview), l'appelant lit son
// levier et l'INJECTE. Ce vecteur fait donc ce que fait le reducer, avec la
// meme signature, au meme endroit (cf `feedback_vector_branching_on_its_own_lever` :
// un levier lu par le test au lieu du point d'appel rend vert des deux cotes).
//
//   ROSTER_SABOTAGE=consigne-sans-provenance -> P1, P2, P3 ROUGISSENT
//   (sans levier : tout vert)

import { test } from "node:test";
import assert from "node:assert/strict";
import { consigneBubble, libelleOrigine, ORIGINES_CONNUES } from "./chat-consigne.mjs";

const actifs = new Set((process.env.ROSTER_SABOTAGE ?? "").split(",").map((s) => s.trim()));
/** Injecte comme le reducer le fait depuis uiSabotaged(). */
const leviers = { sansProvenance: actifs.has("consigne-sans-provenance") };

const CONSIGNE = "Importe le projet situe dans /tmp/atelier.\n\nExplore avec Glob...";
const AT = "2026-09-10T08:12:00.000Z";

test("F1: la bulle est du cote de qui DEMANDE, et elle porte le texte envoye", () => {
  const b = consigneBubble({ agent: "intendance", text: CONSIGNE, origine: "intendance", at: AT }, leviers);
  // `role: "user"` n'est pas cosmetique : c'est lui qui range la bulle a droite
  // ET qui rend le tour datable (debutTourValide cherche le dernier message user
  // pour mesurer la duree du tour ; sans bulle il rendait null).
  assert.equal(b.role, "user");
  assert.equal(b.text, CONSIGNE);
  assert.equal(b.at, AT);
  // `done` : une consigne n'est pas un flux, elle est complete a la pose. Une
  // bulle non-done serait fusionnee par le case chat.stream comme un tour
  // d'assistant en cours.
  assert.equal(b.done, true);
  assert.equal(b.kind, "text");
});

test("F2: un texte absent donne une bulle VIDE, jamais undefined", () => {
  // Une bulle dont `text` serait undefined casserait le rendu (whitespace-pre-wrap
  // sur undefined) au lieu de montrer une consigne vide - un defaut qui ne se
  // verrait qu'en production, sur le seul cas ou le moteur emet sans texte.
  const b = consigneBubble({ agent: "intendance", origine: "intendance", at: AT }, leviers);
  assert.equal(b.text, "");
});

test("P1: la provenance est PORTEE - la bulle ne s'attribue pas a Matteo", () => {
  const b = consigneBubble({ agent: "intendance", text: CONSIGNE, origine: "intendance", at: AT }, leviers);
  assert.equal(b.source?.channel, "moteur");
  assert.equal(b.source?.via, "via l'intendance");
});

test("P2: une origine INCONNUE se rend quand meme - jamais une bulle muette", () => {
  // Doctrine « Non classe » : ce qu'on ne sait pas nommer reste visible. Une
  // origine inconnue qui retirerait la provenance ferait exactement le defaut
  // que ce module existe pour empecher, et seulement sur les cas neufs.
  const b = consigneBubble({ agent: "x", text: "t", origine: "rituel-du-matin", at: AT }, leviers);
  assert.equal(b.source?.via, "via le moteur");
});

test("P3: une origine ABSENTE se rend aussi", () => {
  const b = consigneBubble({ agent: "x", text: "t", at: AT }, leviers);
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
