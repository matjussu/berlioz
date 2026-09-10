// VECTEUR de la vue des assets du tableau de bord projet : filtre par nom et
// LISTE PLATE triee par date decroissante.
//
// La propriete a CHANGE le 10/09 (recette Matteo, ordre 2026-09-10-1254) : le
// groupement par familles est retire, la section rend une seule liste. Ce
// fichier suit ce changement au lieu de rester vert sur l'ancienne forme - les
// tests G1/G2/G3 jugeaient des familles qui n'existent plus. Ce qui restait vrai
// a ete GARDE, re-exprime a plat (aucun document perdu, aucune exception sur une
// liste vide) ; ce qui ne concernait que le groupement est parti avec lui.
//
// L'ABSENCE DE FAMILLES EST STRUCTURELLE, donc elle n'a pas de levier : il n'y a
// plus de code de groupement a saboter. Elle se verifie autrement, et c'est dit
// ici pour qu'on ne la croie pas gardee par ce fichier - `grouperAssets` et
// `FAMILLES` n'existent plus (ce vecteur ne compilerait pas s'ils etaient
// rappeles), et le vecteur d'interface exige zero en-tete de famille a l'ecran.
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
//   ROSTER_SABOTAGE=assets-tri-par-chemin    -> T1, T2, T3, L2 ROUGISSENT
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
import { filtrerAssets, listerAssets, nomAsset, parDateDesc } from "./assets-vue.mjs";

// ---------- DECOR : de vrais fichiers, de vraies dates, le vrai scan ----------

/**
 * Les noms sont choisis pour que l'ordre PAR CHEMIN et l'ordre PAR DATE soient
 * differents. Sans cet ecart, le vecteur ne saurait pas distinguer les deux
 * tris. Les NATURES sont volontairement melangees (png, pdf, md, csv) : c'est
 * ce qui permet a T2 de montrer ce que la liste plate apporte, et ce que le
 * groupement empechait.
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

// ---------- TRI, SUR UNE LISTE PLATE ----------

test("T1: le plus recent passe devant, contre l'ordre des noms (zz- avant aa-)", () => {
  const noms = listerAssets(ASSETS, LEVIERS).map((a) => nomAsset(a.path));
  assert.ok(
    noms.indexOf("zz-note-recente.md") < noms.indexOf("aa-vieux-recap.md"),
    `l'ordre rendu est ${noms.join(", ")}`,
  );
});

test("T2: LE GAIN DE LA LISTE PLATE - l'ordre est GLOBAL, pas par nature", () => {
  // C'est exactement ce que le groupement empechait, et la raison du retrait.
  // Le .csv est le plus recent ; sous familles il ouvrait la famille « Données »
  // et non la PAGE, et un .md plus ancien pouvait se lire au-dessus de lui parce
  // qu'il appartenait a une famille classee plus haut. Le tri etait juste a
  // l'interieur de chaque bloc et faux a l'echelle ou on le regarde.
  //
  // On exige donc l'ordre chronologique COMPLET, toutes natures confondues.
  const rendu = listerAssets(ASSETS, LEVIERS).map((a) => nomAsset(a.path));
  assert.deepEqual(rendu, [
    "tableau.csv",         // 09-10, csv
    "zz-note-recente.md",  // 09-09, md
    "aa-vieux-recap.md",   // 09-01, md
    "03-specs.pdf",        // 05-05, pdf
    "01-vieille-capture.png", // 01-01, png
  ]);
});

test("T3: LA PROPRIETE - le document le plus recent est le PREMIER de la page", () => {
  assert.equal(nomAsset(listerAssets(ASSETS, LEVIERS)[0].path), PLUS_RECENT);
});

test("T4: le tri ne MUTE pas la liste d'entree (digest.assets reste l'ordre du moteur)", () => {
  const avant = ASSETS.map((a) => a.path);
  listerAssets(ASSETS, LEVIERS);
  assert.deepEqual(
    ASSETS.map((a) => a.path),
    avant,
    "un tri en place ferait danser la liste que d'autres lecteurs partagent",
  );
});

test("FALSIFICATION assets-tri-par-chemin : le plus recent n'est plus en premier", () => {
  const honnete = listerAssets(ASSETS);
  const sabote = listerAssets(ASSETS, { triSuitLeChemin: true });
  // Le levier CHANGE l'observation : protege de la preuve vide.
  assert.notDeepEqual(
    honnete.map((a) => a.path),
    sabote.map((a) => a.path),
    "le levier doit changer la sortie",
  );
  assert.equal(nomAsset(honnete[0].path), PLUS_RECENT);
  assert.notEqual(nomAsset(sabote[0].path), PLUS_RECENT, "sous levier, T3 doit tomber");
  // Et ce qu'il sert est bien l'ordre d'AVANT, pas un ordre invente.
  assert.equal(nomAsset(sabote[0].path), "01-vieille-capture.png");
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

// ---------- LA LISTE ----------

test("L1: la liste ne PERD aucun document", () => {
  const rendus = listerAssets(ASSETS, LEVIERS).map((a) => a.path);
  assert.deepEqual([...rendus].sort(), ASSETS.map((a) => a.path).sort());
});

test("L2: un type inconnu se range comme les autres - il n'a plus de cas a part", () => {
  // Ce test REMPLACE l'ancien G3, qui exigeait qu'un type hors familles tombe
  // dans « Autres » plutot que de disparaitre. Le risque qu'il gardait vient du
  // groupement lui-meme : c'est le `filter` par `kinds` qui pouvait laisser un
  // document de cote. A plat, le `kind` n'entre plus dans le calcul, donc la
  // perte n'est plus possible - la garde est partie avec ce qu'elle rattrapait.
  //
  // On ne supprime pas l'assertion pour autant : on verifie que le document
  // exotique est bien rendu, et A SA PLACE CHRONOLOGIQUE. C'est plus fort que
  // l'ancien « il ne disparait pas » - il n'est plus relegue en fin de page.
  const exotique = { path: "/tmp/x/schema.dwg", kind: "dwg", mtime: "2026-09-11T10:00:00.000Z" };
  const rendu = listerAssets([...ASSETS, exotique], LEVIERS);
  assert.equal(rendu.length, ASSETS.length + 1);
  assert.equal(nomAsset(rendu[0].path), "schema.dwg", "le plus recent, quel que soit son type");
});

test("L3: liste vide ou entree absente -> liste vide, jamais une exception", () => {
  assert.deepEqual(listerAssets([]), []);
  assert.deepEqual(listerAssets(undefined), []);
  assert.deepEqual(filtrerAssets(undefined, "x"), []);
});

process.on("exit", () => fs.rmSync(RACINE, { recursive: true, force: true }));
