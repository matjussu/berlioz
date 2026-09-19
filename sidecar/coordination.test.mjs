// Unitaires de l'autorisation de commande inter-agents (a sec, sans supervisor).
// Ils jugent la DIRECTION (coordinateur -> subordonne, sens unique), la defense
// en profondeur par l'arete, la validation d'une cible, et la derivation des
// subordonnes.
//
// FALSIFICATION (regle 9). Le controle POSITIF (le coordinateur commande son
// subordonne = ok) tourne DANS LE MEME RUN que les negatifs, pour qu'un refus
// ne soit jamais vacant (une fonction qui refuse TOUT passerait les negatifs
// sans rien prouver). Sous ROSTER_SABOTAGE=commande-hierarchie-ouverte, la
// direction est ignoree : le non-coordinateur (b), le sens inverse (c) et le
// "aucun coordinateur declare" passent au lieu de rougir -> ces assertions
// echouent, le controle positif reste vert. Le fichier rougit sur ce qui compte.
// (Voir la CASE COORDINATION-DIRECTION de test-falsification.mjs.)
//
// L'enforcement REEL (le supervisor consulte bien peutCommander au point d'envoi)
// sera juge en Lot B, sur le vrai chemin IPC. Un unitaire prouve que le predicat
// se comporte bien, jamais que l'agent l'atteint.

import { test } from "node:test";
import assert from "node:assert/strict";
import { peutCommander, validerCible, subordonnesDe } from "./src/coordination.mjs";

const sabote = (process.env.ROSTER_SABOTAGE ?? "")
  .split(",")
  .map((s) => s.trim())
  .includes("commande-hierarchie-ouverte");

// Graphe minimal : A<->B relies, C<->B relies, D isole.
const graphe = { aretes: [["a", "b"], ["b", "c"]] };

// --- peutCommander : DIRECTION (le coeur) ---

test("CONTROLE POSITIF : le coordinateur direct commande son subordonne (arete presente)", () => {
  // a est le coordinateur de b. Reste VRAI meme sous le levier (le levier
  // n'ouvre que la direction, il ne casse pas un cas deja legitime).
  const v = peutCommander({ from: "a", to: "b", coordinateurDeTo: "a", graphe });
  assert.equal(v.ok, true, v.raison);
});

test("(b) un NON-coordinateur, meme relie par une arete, ne commande pas -> refus", () => {
  // c est relie a b (arete b-c) mais n'est PAS le coordinateur de b (c'est a).
  const v = peutCommander({ from: "c", to: "b", coordinateurDeTo: "a", graphe });
  if (sabote) {
    // Sous le levier, la direction est ignoree -> ce refus attendu passe (ok)
    // et l'assertion ci-dessous rougit. C'est le but.
    assert.equal(v.ok, false, "FALSIF attendue : sous le levier, le non-coordinateur passe");
  } else {
    assert.equal(v.ok, false);
    assert.match(v.raison, /coordinateur direct/);
  }
});

test("(c) SENS INVERSE : le subordonne ne commande pas son coordinateur -> refus structurel", () => {
  // Reverse de (a commande b) : b tente de commander a. a est une racine
  // (coordinateur null) -> b n'est pas le coordinateur de a. Arete a-b presente,
  // donc le refus vient bien de la DIRECTION, pas de l'arete.
  const v = peutCommander({ from: "b", to: "a", coordinateurDeTo: null, graphe });
  assert.equal(v.ok, false, sabote ? "FALSIF attendue : sous le levier, le sens inverse passe" : v.raison);
});

test("DEFAUT-DENY : aucun coordinateur declare pour la cible -> refus", () => {
  const v = peutCommander({ from: "a", to: "b", coordinateurDeTo: null, graphe });
  assert.equal(v.ok, false, sabote ? "FALSIF attendue : sous le levier, l'absence de coordinateur passe" : v.raison);
});

// --- peutCommander : DEFENSE EN PROFONDEUR (arete) et gardes ---

test("DEFENSE EN PROFONDEUR : coordinateur direct mais AUCUNE arete -> refus (le levier ne l'ouvre pas)", () => {
  // a coordinateur de d, mais d n'a aucune arete dans le graphe.
  const v = peutCommander({ from: "a", to: "d", coordinateurDeTo: "a", graphe });
  assert.equal(v.ok, false); // vrai meme sous le levier : le levier ne casse que la direction
  assert.match(v.raison, /arete de communication/);
});

test("un agent ne se commande pas lui-meme", () => {
  const v = peutCommander({ from: "a", to: "a", coordinateurDeTo: "a", graphe });
  assert.equal(v.ok, false);
});

test("from/to manquants ou non-slug -> refus", () => {
  assert.equal(peutCommander({ from: "", to: "b", coordinateurDeTo: "a", graphe }).ok, false);
  assert.equal(peutCommander({ from: "a", to: null, coordinateurDeTo: "a", graphe }).ok, false);
});

// --- validerCible : integrite du champ coordinateur ---

test("validerCible : null/vide retire le lien (racine sans parent)", () => {
  assert.deepEqual(validerCible({ agent: "b", coordinateur: null, existe: () => true }), { ok: true, val: null });
  assert.deepEqual(validerCible({ agent: "b", coordinateur: "", existe: () => true }), { ok: true, val: null });
});

test("validerCible : cible existante -> retenue", () => {
  assert.deepEqual(validerCible({ agent: "b", coordinateur: "a", existe: (s) => s === "a" }), { ok: true, val: "a" });
});

test("validerCible : auto-coordination refusee", () => {
  const r = validerCible({ agent: "a", coordinateur: "a", existe: () => true });
  assert.equal(r.ok, false);
  assert.match(r.raison, /son propre coordinateur/);
});

test("validerCible : cible inconnue refusee (pas de reference morte)", () => {
  const r = validerCible({ agent: "b", coordinateur: "fantome", existe: () => false });
  assert.equal(r.ok, false);
  assert.match(r.raison, /inconnu/);
});

// --- subordonnesDe : derivation, une seule verite ---

test("subordonnesDe : DERIVE les subordonnes du scan des fiches (jamais stockes), trie", () => {
  const fiches = [
    { slug: "a", coordinateur: null },
    { slug: "telead", coordinateur: "a" },
    { slug: "cm", coordinateur: "a" },
    { slug: "claudette", coordinateur: "telead" },
  ];
  assert.deepEqual(subordonnesDe(fiches, "a"), ["cm", "telead"]);
  assert.deepEqual(subordonnesDe(fiches, "telead"), ["claudette"]);
  assert.deepEqual(subordonnesDe(fiches, "claudette"), []);
});

test("subordonnesDe : coordinateur vide -> aucun subordonne", () => {
  assert.deepEqual(subordonnesDe([{ slug: "x", coordinateur: "a" }], null), []);
});
