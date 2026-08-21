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
  signatureAnnuaire,
  ajouterArete,
  retirerArete,
  definirPairs,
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

// ---- signatureAnnuaire : detection de changement pour le reveil (C2b) ----

test("signatureAnnuaire : stable a l'ordre d'entree pres (memes pairs => meme signature)", () => {
  const a = signatureAnnuaire([
    { slug: "b", name: "B", role: "dev" },
    { slug: "a", name: "A", role: "ops" },
  ]);
  const b = signatureAnnuaire([
    { slug: "a", name: "A", role: "ops" },
    { slug: "b", name: "B", role: "dev" },
  ]);
  assert.equal(a, b, "l'ordre d'entree ne change pas la signature");
});

test("signatureAnnuaire : un pair AJOUTE ou RETIRE change la signature", () => {
  const base = signatureAnnuaire([{ slug: "a", name: "A", role: "dev" }]);
  const ajout = signatureAnnuaire([
    { slug: "a", name: "A", role: "dev" },
    { slug: "b", name: "B", role: "ops" },
  ]);
  assert.notEqual(base, ajout, "ajouter un pair doit diverger");
  const retire = signatureAnnuaire([]);
  assert.notEqual(base, retire, "retirer le dernier pair doit diverger");
});

test("signatureAnnuaire : un ROLE (ou un nom) qui change fait diverger", () => {
  const avant = signatureAnnuaire([{ slug: "a", name: "A", role: "dev" }]);
  const roleChange = signatureAnnuaire([{ slug: "a", name: "A", role: "lead" }]);
  const nomChange = signatureAnnuaire([{ slug: "a", name: "Alice", role: "dev" }]);
  assert.notEqual(avant, roleChange, "un role change doit diverger");
  assert.notEqual(avant, nomChange, "un nom change doit diverger");
});

test("signatureAnnuaire : `wakeable` N'ENTRE PAS (etat runtime, pas un changement de graphe)", () => {
  const up = signatureAnnuaire([{ slug: "a", name: "A", role: "dev", wakeable: true }]);
  const down = signatureAnnuaire([{ slug: "a", name: "A", role: "dev", wakeable: false }]);
  assert.equal(up, down, "un pair qui s'allume/eteint pendant le sommeil ne declenche pas de reinjection");
});

test("signatureAnnuaire : role null et role absent rendent la meme signature (pas de faux changement)", () => {
  const nul = signatureAnnuaire([{ slug: "a", name: "A", role: null }]);
  const absent = signatureAnnuaire([{ slug: "a", name: "A" }]);
  assert.equal(nul, absent, "null et absent sont la meme absence de role");
});

// ---- mutateurs d'arete (C5) : ecriture atomique non-orientee ----

test("ajouterArete : idempotent, et l'arete est vue des DEUX cotes", () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "graphe-mut-"));
  try {
    ajouterArete(ws, "a", "b");
    ajouterArete(ws, "b", "a"); // meme arete, ordre inverse
    ajouterArete(ws, "a", "b"); // deja la
    const g = lireGraphe(ws);
    assert.equal(g.aretes.length, 1, "une seule arete malgre 3 ajouts");
    assert.deepEqual(voisins(g, "a"), ["b"]);
    assert.deepEqual(voisins(g, "b"), ["a"], "b derive a sans 2e ecriture");
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test("retirerArete : retire des DEUX cotes (une seule arete)", () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "graphe-mut-"));
  try {
    ecrireGraphe(ws, [["a", "b"], ["a", "c"]]);
    retirerArete(ws, "b", "a"); // ordre inverse, doit marcher
    const g = lireGraphe(ws);
    assert.deepEqual(voisins(g, "a"), ["c"], "a ne voit plus b");
    assert.deepEqual(voisins(g, "b"), [], "b ne voit plus a (retrait des deux cotes)");
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test("definirPairs : pose l'ensemble des pairs de A en UN write, B derive le lien", () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "graphe-mut-"));
  try {
    // un lien preexistant entre c et d, qui ne touche pas A : il doit survivre.
    ecrireGraphe(ws, [["c", "d"]]);
    definirPairs(ws, "a", ["b", "c"]);
    let g = lireGraphe(ws);
    assert.deepEqual(voisins(g, "a"), ["b", "c"], "A a exactement ses pairs voulus");
    assert.deepEqual(voisins(g, "b"), ["a"], "B derive A sans 2e ecriture");
    assert.ok(aUneArete(g, "c", "d"), "l'arete c-d, qui ne touche pas A, a survecu");
    // retrait : A ne garde que b -> c ne voit plus A
    definirPairs(ws, "a", ["b"]);
    g = lireGraphe(ws);
    assert.deepEqual(voisins(g, "a"), ["b"]);
    assert.deepEqual(voisins(g, "c"), ["d"], "c ne voit plus A (retrait des deux cotes), garde d");
    assert.deepEqual(voisins(g, "b"), ["a"]);
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test("definirPairs : ignore l'auto-lien et les doublons", () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "graphe-mut-"));
  try {
    definirPairs(ws, "a", ["a", "b", "b"]);
    const g = lireGraphe(ws);
    assert.deepEqual(voisins(g, "a"), ["b"], "pas d'auto-lien, pas de doublon");
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});
