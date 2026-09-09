// GROUPEMENT PAR PROVIDER - ce que ces tests gardent.
//
// La propriété qui compte n'est pas « les items sont bien répartis » (ça, une
// relecture le voit), c'est que **l'ordre des groupes ne bouge pas quand on
// coche**. Un tri qui suit les cases fait sauter la carte sous le curseur au
// moment du clic, et le clic suivant tombe ailleurs. Ce défaut-là ne lève
// jamais d'exception et ne se voit pas sur une capture : il se voit sur le
// geste, c'est-à-dire nulle part dans une suite de tests ordinaire.
//
// Falsification (règle 9) : les leviers sont des ARGUMENTS, pas des variables
// d'environnement - le module est pur et le composant lui passe uiSabotaged().
//   triSuitActifs -> le test d'ordre doit rougir
//   toutReplie    -> le test d'ouverture doit rougir

import test from "node:test";
import assert from "node:assert/strict";
import { grouperParProvider, compterGroupes } from "./groupes-provider.mjs";

const NOMS = {
  google: { nom: "Google" },
  notion: { nom: "Notion" },
  vercel: { nom: "Vercel" },
  anthropic: { nom: "Anthropic" },
  maison: { nom: "Maison" },
  "non-attribue": { nom: "Non attribué" },
};

const JEU = [
  { id: "gmail", provider: "google", actif: false },
  { id: "drive", provider: "google", actif: false },
  { id: "notion", provider: "notion", actif: false },
  { id: "vercel", provider: "vercel", actif: false },
  { id: "peers", provider: "maison", actif: false },
  { id: "inconnu", provider: "non-attribue", actif: false },
];

const ordre = (groupes) => groupes.map((g) => g.provider);

test("l'ordre des groupes ne dépend PAS des cases cochées", () => {
  // LE test du lot. On coche progressivement, l'ordre doit rester identique.
  const reference = ordre(grouperParProvider(JEU, NOMS));

  for (const cible of ["vercel", "notion", "google", "maison"]) {
    const bascule = JEU.map((i) => (i.provider === cible ? { ...i, actif: true } : i));
    assert.deepEqual(
      ordre(grouperParProvider(bascule, NOMS)),
      reference,
      `cocher ${cible} a déplacé des cartes : au clic, la carte saute sous le curseur`,
    );
  }

  // Et tout coché : toujours le même ordre.
  const tout = JEU.map((i) => ({ ...i, actif: true }));
  assert.deepEqual(ordre(grouperParProvider(tout, NOMS)), reference);
});

test("le levier de tri sait casser cette propriété (contrôle positif)", () => {
  // Sans ce cas, le test précédent serait satisfait par un tri qui ne trie
  // rien. On exige que le levier produise réellement un ordre DIFFÉRENT.
  const bascule = JEU.map((i) => (i.provider === "vercel" ? { ...i, actif: true } : i));
  const sain = ordre(grouperParProvider(bascule, NOMS));
  const sabote = ordre(grouperParProvider(bascule, NOMS, { triSuitActifs: true }));
  assert.notDeepEqual(sabote, sain, "le levier n'a rien changé : il ne mesure rien");
  assert.equal(sabote[0], "vercel", "sous levier, le groupe coché doit remonter en tête");
});

test("les fourre-tout sont épinglés en bas, dans l'ordre Maison puis Non attribué", () => {
  const o = ordre(grouperParProvider(JEU, NOMS));
  assert.deepEqual(o.slice(-2), ["maison", "non-attribue"]);
  // Et une marque qui trierait après eux alphabétiquement reste devant.
  const avecZ = [...JEU, { id: "z", provider: "zzz", actif: false }];
  const o2 = ordre(grouperParProvider(avecZ, { ...NOMS, zzz: { nom: "Zzz" } }));
  assert.deepEqual(o2.slice(-2), ["maison", "non-attribue"]);
  assert.ok(o2.indexOf("zzz") < o2.indexOf("maison"));
});

test("les marques sont triées alphabétiquement, accents compris", () => {
  const items = [
    { id: "a", provider: "zeta" },
    { id: "b", provider: "alpha" },
    { id: "c", provider: "eleve" },
  ];
  const noms = { zeta: { nom: "Zeta" }, alpha: { nom: "Alpha" }, eleve: { nom: "Élevé" } };
  assert.deepEqual(ordre(grouperParProvider(items, noms)), ["alpha", "eleve", "zeta"]);
});

test("un groupe portant un item attribué s'ouvre, les autres restent repliés", () => {
  const items = JEU.map((i) => (i.id === "gmail" ? { ...i, actif: true } : i));
  const g = grouperParProvider(items, NOMS);
  const google = g.find((x) => x.provider === "google");
  assert.equal(google.ouvertParDefaut, true, "le groupe attribué doit s'ouvrir");
  for (const autre of g.filter((x) => x.provider !== "google")) {
    assert.equal(autre.ouvertParDefaut, false, `${autre.provider} ne devrait pas s'ouvrir`);
  }
});

test("le levier tout-replié sait casser l'ouverture (contrôle positif)", () => {
  const items = JEU.map((i) => (i.id === "gmail" ? { ...i, actif: true } : i));
  const g = grouperParProvider(items, NOMS, { toutReplie: true });
  assert.equal(
    g.some((x) => x.ouvertParDefaut),
    false,
    "sous levier, plus rien ne doit s'ouvrir - sinon le test d'ouverture ne prouve rien",
  );
});

test("un item sans provider n'est pas perdu : il tombe en Non attribué", () => {
  // Il ne doit ni disparaître, ni être deviné d'après son nom.
  const g = grouperParProvider([{ id: "orphelin" }, { id: "vide", provider: "" }], NOMS);
  assert.equal(g.length, 1);
  assert.equal(g[0].provider, "non-attribue");
  assert.deepEqual(g[0].items.map((i) => i.id), ["orphelin", "vide"]);
});

test("un provider absent du registre garde son id plutôt qu'un nom vide", () => {
  const g = grouperParProvider([{ id: "x", provider: "marque-inconnue" }], {});
  assert.equal(g[0].nom, "marque-inconnue");
});

test("l'ordre des items DANS un groupe suit l'entrée (stable)", () => {
  const items = [
    { id: "c", provider: "google" },
    { id: "a", provider: "google" },
    { id: "b", provider: "google" },
  ];
  assert.deepEqual(
    grouperParProvider(items, NOMS)[0].items.map((i) => i.id),
    ["c", "a", "b"],
  );
});

test("le compte d'une section additionne items et attribués", () => {
  const items = JEU.map((i) => (i.provider === "google" ? { ...i, actif: true } : i));
  assert.deepEqual(compterGroupes(grouperParProvider(items, NOMS)), { items: 6, actifs: 2 });
  assert.deepEqual(compterGroupes([]), { items: 0, actifs: 0 });
});

test("entrée vide ou absente ne casse pas", () => {
  assert.deepEqual(grouperParProvider([], NOMS), []);
  assert.deepEqual(grouperParProvider(undefined, NOMS), []);
});
