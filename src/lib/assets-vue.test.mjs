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
//   ROSTER_SABOTAGE=assets-compte-extrapole  -> C2 ROUGIT (C3 NON, voir plus bas)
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
import { scanAssets, TYPES_DOCUMENTS } from "../../sidecar/src/projects/scan.mjs";
import {
  filtrerAssets,
  listerAssets,
  nomAsset,
  parDateDesc,
  FAMILLES_TIROIR,
  compterFamilles,
  resumerAssets,
  formatOctets,
} from "./assets-vue.mjs";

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
  compteExtrapole: actifs.has("assets-compte-extrapole"),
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

// ---------- LE COMPTE PAR FAMILLE DU PIED DU TIROIR (lot 4c) ----------

test("C1: la table des familles couvre EXACTEMENT la liste blanche du scan", () => {
  // LE CONTROLE SE FAIT DANS LES DEUX SENS, et c'est ce qui en fait un filet.
  // Un seul sens laisserait passer la moitie qui compte : une extension ajoutee
  // au scan sans etre ajoutee ici tomberait en silence dans « autres », et
  // personne ne verrait jamais la difference a l'ecran.
  const couvertes = new Set(FAMILLES_TIROIR.flatMap((f) => f.kinds));
  const scannees = new Set(TYPES_DOCUMENTS);
  const oubliees = [...scannees].filter((k) => !couvertes.has(k)).sort();
  const inventees = [...couvertes].filter((k) => !scannees.has(k)).sort();
  assert.deepEqual(oubliees, [], `types scannes qu'aucune famille ne reclame : ${oubliees}`);
  assert.deepEqual(inventees, [], `types reclames que le scan ne surface jamais : ${inventees}`);
});

test("C2: LA PROPRIETE - le compte est REEL, un passage par document", () => {
  // Le decor : 1 png, 1 pdf, 2 md, 1 csv. Ces chiffres ne dependent d'aucun
  // ordre, contrairement a l'echantillon que le levier prend.
  const { total, familles } = compterFamilles(ASSETS, LEVIERS);
  assert.equal(total, 5);
  assert.deepEqual(
    familles.map((f) => [f.cle, f.n]),
    [
      ["images", 1],
      ["documents", 1],
      ["code", 3],
    ],
  );
});

test("C3: la somme des familles vaut le total - aucun document hors compte", () => {
  // CE CONTROLE NE SAIT PAS ATTRAPER L'EXTRAPOLATION, et c'est dit ici pour
  // qu'on ne le croie pas. La maquette donne sa troisieme famille par
  // SOUSTRACTION (total - images - documents) : la somme y vaut le total par
  // construction, meme quand chaque effectif est faux. Il garde autre chose -
  // qu'aucun document ne se perde entre les familles - et c'est C2 qui garde la
  // justesse. Les deux ensemble, jamais l'un pour l'autre.
  const { total, familles } = compterFamilles(ASSETS, LEVIERS);
  assert.equal(
    familles.reduce((s, f) => s + f.n, 0),
    total,
  );
});

test("C4: une famille a zero n'est pas rendue", () => {
  const seulementDesImages = ASSETS.filter((a) => a.kind === "png");
  const { familles } = compterFamilles(seulementDesImages);
  assert.deepEqual(familles.map((f) => f.cle), ["images"]);
});

test("C5: un type qu'aucune famille ne reclame tombe dans « autres », jamais dans le vide", () => {
  // Le repli n'a aujourd'hui AUCUN producteur reel (C1 l'etablit) : il existe
  // pour que le compte ne perde rien le jour ou la liste blanche bougera. On le
  // prouve donc sur une entree fabriquee, et on le dit.
  const exotique = { path: "/tmp/x/schema.dwg", kind: "dwg", mtime: "2026-09-11T10:00:00.000Z" };
  const { total, familles } = compterFamilles([...ASSETS, exotique]);
  assert.equal(total, 6);
  assert.equal(familles.find((f) => f.cle === "autres")?.n, 1);
  assert.equal(familles.reduce((s, f) => s + f.n, 0), 6, "rien ne se perd");
});

test("C6: liste vide ou absente -> total 0 et aucune famille, jamais une exception", () => {
  assert.deepEqual(compterFamilles([]), { total: 0, familles: [] });
  assert.deepEqual(compterFamilles(undefined), { total: 0, familles: [] });
});

test("FALSIFICATION assets-compte-extrapole : les effectifs cessent d'etre ceux du dossier", () => {
  const honnete = compterFamilles(ASSETS);
  const sabote = compterFamilles(ASSETS, { compteExtrapole: true });
  // Le levier CHANGE l'observation : protege de la preuve vide.
  assert.notDeepEqual(
    honnete.familles.map((f) => [f.cle, f.n]),
    sabote.familles.map((f) => [f.cle, f.n]),
    "le levier doit changer la sortie, sinon il mesure sa propre presence",
  );
  // Au moins une famille ment sur le dossier. C'est ce que C2 exige, et c'est
  // ce qui tombe.
  const reel = new Map(honnete.familles.map((f) => [f.cle, f.n]));
  const menteuses = sabote.familles.filter((f) => reel.get(f.cle) !== f.n);
  assert.ok(menteuses.length > 0, `aucune famille ne diverge : ${JSON.stringify(sabote.familles)}`);
  // ET LE POINT QUI JUSTIFIE C2 : la somme, elle, tient toujours. Un vecteur
  // qui se contenterait de C3 resterait vert sous ce levier.
  assert.equal(sabote.familles.reduce((s, f) => s + f.n, 0), sabote.total);
});

// ---------- LE RESUME « N · X Mo » (lot 4c) ----------

test("R1: le resume porte le compte reel et la somme des octets de la liste", () => {
  const attendu = ASSETS.reduce((s, a) => s + a.bytes, 0);
  assert.deepEqual(resumerAssets(ASSETS), { nombre: 5, octets: attendu });
  assert.ok(attendu > 0, "temoin : le scan rend bien des tailles non nulles");
});

test("R2: une entree sans taille compte pour zero, et ne rend pas le resume illisible", () => {
  // Un NaN contaminerait la somme entiere : une information juste (le compte et
  // le poids des autres) disparaitrait a cause d'une seule qui manque.
  const r = resumerAssets([...ASSETS, { path: "/tmp/x/sans.md", kind: "md", mtime: "2026-09-11T10:00:00.000Z" }]);
  assert.equal(r.nombre, 6);
  assert.equal(Number.isFinite(r.octets), true);
  assert.equal(r.octets, ASSETS.reduce((s, a) => s + a.bytes, 0));
});

test("R3: les octets se disent en base 1024, comme partout ailleurs dans l'app", () => {
  // La base n'est pas un gout : `5 * 1024 * 1024` annonce « 5 Mo maximum » dans
  // AgentSetup.tsx (l.276-277). Deux bases, et le mot « Mo » voudrait dire deux
  // choses dans le meme produit.
  assert.equal(formatOctets(5 * 1024 * 1024), "5 Mo");
  assert.equal(formatOctets(212 * 1024 * 1024), "212 Mo");
  assert.equal(formatOctets(1024), "1 Ko");
  assert.equal(formatOctets(1536), "1,5 Ko");
  assert.equal(formatOctets(512), "512 o");
  assert.equal(formatOctets(0), "0 o");
  // Jamais un NaN a l'ecran : une taille absente se dit « 0 o », pas « NaN Mo ».
  assert.equal(formatOctets(undefined), "0 o");
  assert.equal(formatOctets(-1), "0 o");
});

process.on("exit", () => fs.rmSync(RACINE, { recursive: true, force: true }));
