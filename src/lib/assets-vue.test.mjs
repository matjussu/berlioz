// VECTEUR de la vue des assets du tableau de bord projet : filtre par nom, tri
// par date decroissante, groupement par famille (chantier C4+C5 du 10/09, ordre
// 2026-09-10-0025).
//
// L'ENTREE N'EST PAS INVENTEE. Le decor cree de vrais fichiers sur le disque,
// leur pose de vraies dates, et appelle le VRAI producteur - `scanAssets` de
// sidecar/src/projects/scan.mjs. Un fixture ecrit a la main testerait l'idee que
// je me fais de la sortie du scan, pas la sortie du scan : c'est le defaut du
// 2026-08 (memoire `feedback_test_inventing_its_own_input`), et il rend vert un
// code qui ne marche sur aucune donnee reelle.
//
// LE DECOR PORTE SON PROPRE TEMOIN. Avant de juger le tri, on VERIFIE que
// l'ordre rendu par le moteur (par chemin) n'est PAS deja l'ordre par date : si
// les deux coincidaient, "le plus recent est en premier" serait vrai sans notre
// tri, et le vecteur serait une tautologie verte.
//
// FALSIFICATION (regle 9), deux leviers. Le composant les lit dans localStorage
// (uiSabotage) et les INJECTE ; sous node ce vecteur les lit dans
// ROSTER_SABOTAGE et les injecte au meme endroit - le levier vit donc la ou le
// vecteur execute, et non dans une branche du test qui se sauterait elle-meme
// (memoire `feedback_vector_branching_on_its_own_lever`).
//
//   ROSTER_SABOTAGE=assets-tri-par-chemin    -> T1, T2, T3 ROUGISSENT
//   ROSTER_SABOTAGE=assets-recherche-inerte  -> F1, F3, F5 ROUGISSENT
//
// Les deux tests nommes FALSIFICATION, eux, injectent leur levier EN DUR et
// restent verts dans les deux modes : ce sont eux qui etablissent que le levier
// change bien l'observation.
//
// Usage : node --test src/lib/assets-vue.test.mjs (cable dans `pnpm test:unit`)
//         pnpm test:assets-vue:falsify        (les deux leviers, doit rougir)

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { scanAssets } from "../../sidecar/src/projects/scan.mjs";
import { filtrerAssets, grouperAssets, nomAsset, parDateDesc } from "./assets-vue.mjs";

// ---------- DECOR : de vrais fichiers, de vraies dates, le vrai scan ----------

/**
 * Les noms sont choisis pour que l'ordre PAR CHEMIN et l'ordre PAR DATE soient
 * differents, a l'interieur d'une famille (aa-/zz-) comme entre familles. Sans
 * cet ecart, le vecteur ne saurait pas distinguer les deux tris.
 */
const FICHIERS = [
  { rel: "01-vieille-capture.png", mtime: "2026-01-01T10:00:00.000Z" },
  { rel: "03-specs.pdf", mtime: "2026-05-05T10:00:00.000Z" },
  { rel: "aa-vieux-recap.md", mtime: "2026-09-01T10:00:00.000Z" },
  { rel: "zz-note-recente.md", mtime: "2026-09-09T10:00:00.000Z" },
  { rel: "sous-dossier/tableau.csv", mtime: "2026-09-10T10:00:00.000Z" }, // le plus recent
];
const PLUS_RECENT = "tableau.csv";

const RACINE = fs.mkdtempSync(path.join(os.tmpdir(), "assets-vue-"));
for (const f of FICHIERS) {
  const abs = path.join(RACINE, f.rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, `contenu de ${f.rel}\n`);
  const t = new Date(f.mtime);
  fs.utimesSync(abs, t, t);
}
const SCAN = scanAssets(RACINE);
const ASSETS = SCAN.assets;

/**
 * LES LEVIERS TELS QUE LE COMPOSANT LES PASSERAIT. Hors ROSTER_SABOTAGE, les
 * deux sont faux et les appels ci-dessous sont exactement ceux de la production.
 */
const actifs = new Set((process.env.ROSTER_SABOTAGE ?? "").split(",").map((s) => s.trim()));
const LEVIERS = {
  triSuitLeChemin: actifs.has("assets-tri-par-chemin"),
  rechercheInerte: actifs.has("assets-recherche-inerte"),
};

test("DECOR: le scan REEL rend les cinq documents, avec un mtime ISO", () => {
  assert.equal(SCAN.disponible, true);
  assert.equal(ASSETS.length, FICHIERS.length);
  for (const a of ASSETS) {
    assert.match(a.mtime, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/, `mtime ISO sur ${a.path}`);
  }
  // Le mtime rendu est bien CELUI QU'ON A POSE : c'est la mesure qui etablit que
  // le moteur exposait deja la date (l'ordre du 10/09 demandait de verifier avant
  // d'aller l'ajouter au scan - il n'y avait rien a ajouter).
  const csv = ASSETS.find((a) => nomAsset(a.path) === PLUS_RECENT);
  assert.equal(csv.mtime, "2026-09-10T10:00:00.000Z");
});

test("TEMOIN DU DECOR: l'ordre du moteur (par chemin) n'est PAS deja l'ordre par date", () => {
  const parChemin = ASSETS.map((a) => a.path);
  const parDate = [...ASSETS].sort(parDateDesc).map((a) => a.path);
  assert.notDeepEqual(
    parChemin,
    parDate,
    "sans ecart entre les deux ordres, le vecteur de tri serait vrai sans le tri",
  );
  // Et le premier du moteur est bien le plus VIEUX : le defaut qu'on corrige.
  assert.equal(nomAsset(parChemin[0]), "01-vieille-capture.png");
});

// ---------- TRI (C5b) ----------

test("T1: dans une famille, le plus recent passe devant (zz- avant aa-, contre l'ordre des noms)", () => {
  const textes = grouperAssets(ASSETS, LEVIERS).find((g) => g.titre === "Textes");
  assert.deepEqual(
    textes.items.map((a) => nomAsset(a.path)),
    ["zz-note-recente.md", "aa-vieux-recap.md"],
  );
});

test("T2: les familles sont ordonnees par leur document le plus recent", () => {
  const titres = grouperAssets(ASSETS, LEVIERS).map((g) => g.titre);
  assert.deepEqual(titres, ["Données", "Textes", "PDF", "Images"]);
});

test("T3: LA PROPRIETE - le document le plus recent est le PREMIER de la page", () => {
  const groupes = grouperAssets(ASSETS, LEVIERS);
  assert.equal(nomAsset(groupes[0].items[0].path), PLUS_RECENT);
});

test("T4: le tri ne MUTE pas la liste d'entree (digest.assets reste l'ordre du moteur)", () => {
  const avant = ASSETS.map((a) => a.path);
  grouperAssets(ASSETS, LEVIERS);
  assert.deepEqual(
    ASSETS.map((a) => a.path),
    avant,
    "un tri en place ferait danser la liste que d'autres lecteurs partagent",
  );
});

test("FALSIFICATION assets-tri-par-chemin : le plus recent n'est plus en premier", () => {
  const honnete = grouperAssets(ASSETS);
  const sabote = grouperAssets(ASSETS, { triSuitLeChemin: true });
  // Le levier CHANGE l'observation : protege de la preuve vide.
  assert.notDeepEqual(
    honnete.map((g) => g.titre),
    sabote.map((g) => g.titre),
    "le levier doit changer la sortie",
  );
  assert.equal(nomAsset(honnete[0].items[0].path), PLUS_RECENT);
  assert.notEqual(
    nomAsset(sabote[0].items[0].path),
    PLUS_RECENT,
    "sous levier, T3 doit tomber",
  );
  // Et ce qu'il sert est bien l'ordre d'AVANT, pas un ordre invente.
  assert.equal(nomAsset(sabote[0].items[0].path), "01-vieille-capture.png");
});

// ---------- RECHERCHE (C5c) ----------

test("F1: le filtre garde les seuls documents dont le NOM contient la requete", () => {
  const r = filtrerAssets(ASSETS, "recap", LEVIERS);
  assert.deepEqual(r.map((a) => nomAsset(a.path)), ["aa-vieux-recap.md"]);
});

test("F2: insensible a la casse", () => {
  assert.deepEqual(
    filtrerAssets(ASSETS, "RECAP", LEVIERS).map((a) => a.path),
    filtrerAssets(ASSETS, "recap", LEVIERS).map((a) => a.path),
  );
});

test("F3: le filtre porte sur le NOM, pas sur le chemin (un nom de dossier ne rend rien)", () => {
  // "sous-dossier" est un segment du chemin du csv. Filtrer sur le chemin
  // complet ferait remonter des documents dont le nom ne contient pas la
  // requete - la recherche ne montrerait pas ce qu'on lui a demande.
  assert.equal(filtrerAssets(ASSETS, "sous-dossier", LEVIERS).length, 0);
});

test("F4: requete blanche ou espaces -> la liste D'ORIGINE, pas une copie", () => {
  assert.equal(filtrerAssets(ASSETS, "", LEVIERS), ASSETS);
  assert.equal(filtrerAssets(ASSETS, "   ", LEVIERS), ASSETS);
});

test("F5: une requete sans correspondance rend une liste VIDE (et pas tout)", () => {
  assert.equal(filtrerAssets(ASSETS, "zzzz-introuvable", LEVIERS).length, 0);
});

test("FALSIFICATION assets-recherche-inerte : le champ est peint, il ne filtre plus", () => {
  const honnete = filtrerAssets(ASSETS, "recap");
  const sabote = filtrerAssets(ASSETS, "recap", { rechercheInerte: true });
  assert.equal(honnete.length, 1);
  assert.equal(sabote.length, ASSETS.length, "sous levier, F1 et F5 doivent tomber");
  assert.notEqual(honnete.length, sabote.length, "le levier doit changer la sortie");
});

// ---------- GROUPEMENT ----------

test("G1: chaque famille rendue est NON VIDE (une famille vide n'a pas d'en-tete a montrer)", () => {
  for (const g of grouperAssets(ASSETS, LEVIERS)) assert.ok(g.items.length > 0, `${g.titre} vide`);
});

test("G2: le groupement ne PERD aucun document", () => {
  const rendus = grouperAssets(ASSETS, LEVIERS).flatMap((g) => g.items.map((a) => a.path));
  assert.deepEqual([...rendus].sort(), ASSETS.map((a) => a.path).sort());
});

test("G3: un type hors des familles connues tombe dans « Autres », il ne disparait pas", () => {
  // ENTREE SYNTHETIQUE, et c'est dit : les cinq familles couvrent AUJOURD'HUI
  // toute la liste blanche du scan (TYPES_DOCUMENTS, scan.mjs:64), donc aucun
  // fichier reel ne peut atteindre cette branche. Elle protege le jour ou un
  // type sera ajoute a la liste blanche sans l'etre aux familles - et ce
  // jour-la, le document doit rester visible, pas s'evaporer.
  const exotique = { path: "/tmp/x/schema.dwg", kind: "dwg", mtime: "2026-09-11T10:00:00.000Z" };
  const groupes = grouperAssets([...ASSETS, exotique], LEVIERS);
  const autres = groupes.find((g) => g.titre === "Autres");
  assert.ok(autres, "la famille Autres doit exister");
  assert.deepEqual(autres.items.map((a) => nomAsset(a.path)), ["schema.dwg"]);
});

test("G4: liste vide ou entree absente -> aucun groupe, jamais une exception", () => {
  assert.deepEqual(grouperAssets([]), []);
  assert.deepEqual(grouperAssets(undefined), []);
  assert.deepEqual(filtrerAssets(undefined, "x"), []);
});

process.on("exit", () => fs.rmSync(RACINE, { recursive: true, force: true }));
