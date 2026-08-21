// Unitaires du graphe de communication (a sec, sans supervisor). Ils jugent la
// forme canonique (une seule verite), la lecture deny-by-default, la derivation
// des voisins, et le predicat d'autorisation dans ses cas limites.
//
// L'enforcement REEL (que le supervisor consulte bien ce predicat au bon point)
// est juge par test-graphe.mjs, sur le vrai chemin IPC, avec falsification. Un
// unitaire prouve que le predicat se comporte bien, jamais que l'agent l'atteint.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  normaliserArete,
  normaliserGraphe,
  lireGraphe,
  ecrireGraphe,
  aUneArete,
  voisins,
  autoriseEnvoiPeer,
  formaterAnnuaire,
} from "./src/graphe.mjs";

test("normaliserArete : trie la paire, rend la meme quel que soit l'ordre", () => {
  assert.deepEqual(normaliserArete(["b", "a"]), ["a", "b"]);
  assert.deepEqual(normaliserArete(["a", "b"]), ["a", "b"]);
});

test("normaliserArete : refuse l'auto-lien et les formes invalides", () => {
  assert.throws(() => normaliserArete(["a", "a"]), /lui-meme/);
  assert.throws(() => normaliserArete(["a"]), /invalide/);
  assert.throws(() => normaliserArete([]), /invalide/);
  assert.throws(() => normaliserArete([1, 2]), /invalide/);
});

test("normaliserGraphe : {a,b} et {b,a} sont la MEME arete (dedup)", () => {
  const g = normaliserGraphe([
    ["jarvis", "claudette"],
    ["claudette", "jarvis"],
    ["cm", "jarvis"],
  ]);
  assert.equal(g.length, 2, "deux aretes distinctes, pas trois");
  assert.deepEqual(g, [
    ["claudette", "jarvis"],
    ["cm", "jarvis"],
  ]);
});

test("lire/ecrire : round-trip canonique, et un graphe reecrit d'un autre ordre est identique", () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "graphe-unit-"));
  try {
    ecrireGraphe(ws, [["b", "a"], ["a", "b"], ["c", "a"]]);
    const g = lireGraphe(ws);
    assert.deepEqual(g.aretes, [["a", "b"], ["a", "c"]]);
    // le fichier porte son en-tete auto-descriptif
    const brut = JSON.parse(fs.readFileSync(path.join(ws, "graphe.json"), "utf8"));
    assert.ok(typeof brut.quoi === "string" && brut.quoi.length > 0);
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test("lireGraphe : absent OU illisible => graphe VIDE (deny-by-default, jamais ouvrir)", () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "graphe-unit-"));
  try {
    assert.deepEqual(lireGraphe(ws).aretes, [], "absent => vide");
    fs.writeFileSync(path.join(ws, "graphe.json"), "{ ceci n'est pas du json");
    assert.deepEqual(lireGraphe(ws).aretes, [], "illisible => vide, pas une ouverture");
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test("aUneArete : independant de l'ordre, faux si absent ou auto", () => {
  const g = { aretes: [["a", "b"]] };
  assert.equal(aUneArete(g, "a", "b"), true);
  assert.equal(aUneArete(g, "b", "a"), true);
  assert.equal(aUneArete(g, "a", "c"), false);
  assert.equal(aUneArete(g, "a", "a"), false);
  assert.equal(aUneArete({ aretes: [] }, "a", "b"), false);
});

test("voisins : liste SCOPEE derivee des aretes, triee, sans doublon", () => {
  const g = { aretes: [["a", "b"], ["a", "c"], ["b", "d"]] };
  assert.deepEqual(voisins(g, "a"), ["b", "c"]);
  assert.deepEqual(voisins(g, "b"), ["a", "d"]);
  assert.deepEqual(voisins(g, "z"), []);
});

// ---- autoriseEnvoiPeer : le predicat que le supervisor consultera ----

const kindMap = (m) => (slug) => m[slug];

test("agent->agent AVEC arete : autorise", () => {
  const g = { aretes: [["dev", "main"]] };
  const v = autoriseEnvoiPeer({
    graphe: g,
    from: "dev",
    to: "main",
    kindDe: kindMap({ dev: "agent", main: "agent" }),
  });
  assert.equal(v.ok, true);
});

test("agent->agent SANS arete : refuse (et deny-by-default sur graphe vide)", () => {
  const kd = kindMap({ dev: "agent", main: "agent" });
  assert.equal(autoriseEnvoiPeer({ graphe: { aretes: [] }, from: "dev", to: "main", kindDe: kd }).ok, false);
  assert.equal(
    autoriseEnvoiPeer({ graphe: { aretes: [["dev", "autre"]] }, from: "dev", to: "main", kindDe: kd }).ok,
    false,
    "une arete vers un tiers n'autorise pas ce lien-ci"
  );
});

test("un bout NON-agent (connecteur / service / inconnu) : hors graphe, laisse passer", () => {
  const kd = kindMap({ dev: "agent", "tg:jarvis": "connector", hub: "service" });
  // agent -> connecteur (channel-out) : le graphe peer ne s'applique pas
  assert.equal(autoriseEnvoiPeer({ graphe: { aretes: [] }, from: "dev", to: "tg:jarvis", kindDe: kd }).ok, true);
  // agent -> service hub : idem
  assert.equal(autoriseEnvoiPeer({ graphe: { aretes: [] }, from: "dev", to: "hub", kindDe: kd }).ok, true);
  // destinataire inconnu du bus : on ne masque pas, bus.publish le refusera
  assert.equal(autoriseEnvoiPeer({ graphe: { aretes: [] }, from: "dev", to: "fantome", kindDe: kd }).ok, true);
});

// ---- formaterAnnuaire : l'annuaire scope injecte (C2) ----

test("formaterAnnuaire : liste vide => dit clairement AUCUN pair (deny visible)", () => {
  const s = formaterAnnuaire([]);
  assert.match(s, /AUCUN/);
  assert.match(s, /refus/i);
  // ne fabrique aucun nom de pair
  assert.doesNotMatch(s, /\[.+\]/);
});

test("formaterAnnuaire : nomme chaque pair AVEC son role et son etat joignable", () => {
  const s = formaterAnnuaire([
    { slug: "jarvis", name: "Jarvis", role: "orchestrateur", wakeable: true },
    { slug: "cm", name: "CM", role: "marketing", wakeable: false },
  ]);
  assert.match(s, /Jarvis \[jarvis\].*orchestrateur.*reveille/s);
  assert.match(s, /CM \[cm\].*marketing.*pas joignable/s);
});

test("formaterAnnuaire : role absent => 'role non precise', jamais un role invente", () => {
  const s = formaterAnnuaire([{ slug: "x", name: "X", role: null, wakeable: true }]);
  assert.match(s, /role non precise/);
});

test("formaterAnnuaire : dit que joindre hors liste est REFUSE (annuaire = connaissance, pas frontiere)", () => {
  const s = formaterAnnuaire([{ slug: "a", name: "A", role: "dev", wakeable: true }]);
  assert.match(s, /AUCUN autre agent|refuse tout envoi hors/i);
});
