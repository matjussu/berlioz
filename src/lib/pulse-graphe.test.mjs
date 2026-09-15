// PULSE LIVE DES ECHANGES (Lot 3, 08/09) - le buffer des bus.message bruts.
//
// La page GRAPHE fait circuler un point vermillon le long de l'arete from->to a
// chaque echange, et garde l'arete "pleine" pendant la fenetre de fraicheur. La
// SOURCE est un buffer des enveloppes bus.message brutes, DISTINCT du fil de
// conversation (capterTrafic, trafic-fil.mjs) qu'on ne touche pas. La logique du
// buffer est PURE et vit ici pour etre testable hors navigateur ; l'animation
// (interpolation le long du trace) est du rendu.
//
// PAS UNE GARANTIE regle 9 (securite / integrite / livraison / persistance) : le
// buffer est teste directement (borne, dedup, filtre agent-agent, echeances de
// redessin), sans levier de sabotage - en fabriquer un prouverait autre chose.
// Les garanties de RENDU du lot 5 V7 (un paquet adosse a un vrai bus.message,
// aucun paquet au repos, arret en fenetre cachee et sous reduced-motion) sont
// jugees dans le navigateur par verify/graphe.verif.mjs, avec leurs leviers.
//
// Usage : node --test src/lib/pulse-graphe.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { capterPulse, traficDepuisPulses, pulsesActifs, prochainReveil } from "./pulse-graphe.mjs";
import { styleArete } from "./graphe-layout.mjs";

const agents = { jarvis: {}, claudette: {}, cm: {} };
const env = (o) => ({
  id: o.id,
  ts: o.ts ?? "2026-09-08T20:00:00.000Z",
  from: o.from,
  to: o.to,
  type: o.type ?? "info",
});

test("capterPulse : un echange agent->agent entre dans le buffer", () => {
  const p = capterPulse([], agents, env({ id: "e1", from: "jarvis", to: "claudette" }), { at: 1000 });
  assert.equal(p.length, 1);
  assert.deepEqual(p[0], { id: "e1", from: "jarvis", to: "claudette", at: 1000 });
});

test("capterPulse : un bout NON-agent (connecteur, hub, humain) est ignore", () => {
  // Le pulse suit une ARETE du graphe, qui est agent<->agent. Un tg:* ou un hub
  // n'a pas d'arete a animer -> on ne l'enregistre pas (comme capterTrafic).
  assert.equal(capterPulse([], agents, env({ id: "e1", from: "tg:canal", to: "claudette" }), { at: 1 }).length, 0);
  assert.equal(capterPulse([], agents, env({ id: "e2", from: "jarvis", to: "hub" }), { at: 1 }).length, 0);
});

test("capterPulse : envelope ignoree -> MEME reference (pas de re-render inutile)", () => {
  const p0 = [];
  assert.equal(capterPulse(p0, agents, env({ id: "e1", from: "tg:x", to: "claudette" }), { at: 1 }), p0);
});

test("capterPulse : DEDUP par id (bus at-least-once)", () => {
  let p = capterPulse([], agents, env({ id: "e1", from: "jarvis", to: "cm" }), { at: 1000 });
  p = capterPulse(p, agents, env({ id: "e1", from: "jarvis", to: "cm" }), { at: 2000 });
  assert.equal(p.length, 1);
  assert.equal(p[0].at, 1000, "le premier gagne, aucun doublon");
});

test("capterPulse : buffer BORNE, on garde les plus recents", () => {
  let p = [];
  for (let i = 0; i < 10; i++) {
    p = capterPulse(p, agents, env({ id: `e${i}`, from: "jarvis", to: "cm" }), { at: i, max: 3 });
  }
  assert.equal(p.length, 3);
  assert.deepEqual(p.map((x) => x.id), ["e7", "e8", "e9"]);
});

test("traficDepuisPulses : la clef canonique (paire triee) porte le DERNIER at", () => {
  const t = traficDepuisPulses([
    { id: "a", from: "jarvis", to: "cm", at: 100 },
    { id: "b", from: "cm", to: "jarvis", at: 300 }, // meme arete, sens inverse
  ]);
  // Une seule clef canonique cm<jarvis -> le plus recent (300).
  assert.deepEqual(Object.keys(t), ["cm\tjarvis"]);
  assert.equal(t["cm\tjarvis"], 300);
});

test("pulsesActifs : recents (age < duree) inclus, vieux exclus", () => {
  const pulses = [
    { id: "a", from: "jarvis", to: "cm", at: 900 },
    { id: "b", from: "jarvis", to: "cm", at: 100 },
  ];
  const actifs = pulsesActifs(pulses, 1000, 200); // fenetre 200ms
  assert.equal(actifs.length, 1);
  assert.equal(actifs[0].id, "a");
});

// --- echeances de redessin (lot 5 V7) ---
const REGLAGES = { dureeMs: 2800, fenetreMs: 8000 };

test("prochainReveil : au repos, rien a animer et aucune echeance", () => {
  assert.deepEqual(prochainReveil([], 5000, REGLAGES), { enCourse: false, dansMs: null });
});

test("prochainReveil : un paquet en course anime ; course finie, le fil plein ne demande qu'un minuteur", () => {
  const p = [{ id: "a", from: "jarvis", to: "cm", at: 1000 }];
  assert.deepEqual(prochainReveil(p, 1100, REGLAGES), { enCourse: true, dansMs: 7901 });
  assert.deepEqual(prochainReveil(p, 4000, REGLAGES), { enCourse: false, dansMs: 5001 });
});

test("prochainReveil : l'echeance tombe exactement ou styleArete bascule de plein a pointille", () => {
  const p = [{ id: "a", from: "jarvis", to: "cm", at: 1000 }];
  const trafic = traficDepuisPulses(p);
  const { dansMs } = prochainReveil(p, 2000, REGLAGES);
  assert.equal(styleArete("cm\tjarvis", trafic, 2000 + dansMs - 1, REGLAGES.fenetreMs), "plein");
  assert.equal(styleArete("cm\tjarvis", trafic, 2000 + dansMs, REGLAGES.fenetreMs), "pointille");
  assert.deepEqual(prochainReveil(p, 2000 + dansMs, REGLAGES), { enCourse: false, dansMs: null });
});

test("prochainReveil : plusieurs fils pleins -> l'echeance la plus proche", () => {
  const p = [
    { id: "a", from: "jarvis", to: "cm", at: 1000 },
    { id: "b", from: "jarvis", to: "claudette", at: 3000 },
  ];
  assert.equal(prochainReveil(p, 5000, REGLAGES).dansMs, 4001);
});
