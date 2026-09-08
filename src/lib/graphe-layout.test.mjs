// AUTO-LAYOUT DES NOEUDS DU GRAPHE D'AGENTS - vecteur du Lot 1 (2026-09-08).
//
// La page GRAPH place les agents sur un canvas. Une position peut etre MEMORISEE
// (localStorage, Lot 4) ; a defaut, elle est DERIVEE ici par autoLayout. Cette
// derivation est PURE et vit dans graphe-layout.mjs pour etre testable hors
// navigateur - le pixel n'est PAS teste ici (temoin visuel = regression + oracle
// verify-kit), seule la GEOMETRIE l'est.
//
// GRILLE CENTREE, espacement FIXE. Mesure du 09/08 (oracle sur la 1re capture) :
// une grille etalee bord-a-bord collait quatre noeuds aux quatre COINS de l'ecran,
// centre vide - ca ne se lit pas comme un graphe, et une arete relierait deux coins
// en traversant tout le vide. On centre donc un bloc a pas fixe : les noeuds se
// groupent au milieu (les aretes du Lot 2 y sont compactes et lisibles), et le
// pan/zoom du Lot 4 sert quand le bloc depasse la vue.
//
// GARANTIE STRUCTURELLE (regle 9) : deux noeuds ne se superposent JAMAIS. Elle
// tient par CONSTRUCTION - chaque index i tombe sur une case (col,row) unique de
// la grille - et non par un reglage sabotable ; on l'ASSERTE directement (le test
// EST la falsification : casser la grille ferait deux positions egales et cet
// assert rougirait). Pas de levier ROSTER_SABOTAGE ici : fabriquer un sabotage
// artificiel sur de la geometrie pure prouverait autre chose (regle 9).
//
// Usage : node --test src/lib/graphe-layout.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  autoLayout,
  routerArete,
  styleArete,
  pointSurTrajet,
  fusionnerPositions,
  depasseSeuil,
  zoomAutourDe,
} from "./graphe-layout.mjs";

const OPTS = { largeur: 1000, hauteur: 700, pasX: 300, pasY: 180 };

test("aucun agent -> aucune position (une Map vide, jamais un trou)", () => {
  const pos = autoLayout([], OPTS);
  assert.ok(pos instanceof Map);
  assert.equal(pos.size, 0);
});

test("un seul agent -> centre du canvas", () => {
  const pos = autoLayout(["jarvis"], OPTS);
  assert.equal(pos.size, 1);
  assert.deepEqual(pos.get("jarvis"), { x: 500, y: 350 });
});

test("N agents -> N positions, une par slug, keyed par slug", () => {
  const slugs = ["jarvis", "claudette", "cm", "vera", "ella"];
  const pos = autoLayout(slugs, OPTS);
  assert.equal(pos.size, slugs.length);
  for (const s of slugs) assert.ok(pos.has(s), `position manquante pour ${s}`);
});

test("STRUCTUREL : deux noeuds ne se superposent jamais", () => {
  // On balaie 1..20 : a chaque taille, toutes les positions sont distinctes.
  for (let n = 2; n <= 20; n++) {
    const slugs = Array.from({ length: n }, (_, i) => `a${i}`);
    const pos = autoLayout(slugs, OPTS);
    const vues = new Set([...pos.values()].map((p) => `${p.x},${p.y}`));
    assert.equal(vues.size, n, `superposition detectee a n=${n}`);
  }
});

test("grille CENTREE : le bloc est centre sur le canvas (centroid = centre)", () => {
  // Grille pleine (n = cols*rows) : le centroid coincide avec le centre du canvas.
  for (const n of [4, 9, 16]) {
    const slugs = Array.from({ length: n }, (_, i) => `a${i}`);
    const pos = autoLayout(slugs, OPTS);
    const xs = [...pos.values()].map((p) => p.x);
    const ys = [...pos.values()].map((p) => p.y);
    const moyX = xs.reduce((s, v) => s + v, 0) / n;
    const moyY = ys.reduce((s, v) => s + v, 0) / n;
    assert.ok(Math.abs(moyX - OPTS.largeur / 2) < 1e-9, `centroid X decentre a n=${n} : ${moyX}`);
    assert.ok(Math.abs(moyY - OPTS.hauteur / 2) < 1e-9, `centroid Y decentre a n=${n} : ${moyY}`);
  }
});

test("espacement FIXE : deux noeuds voisins d'une rangee sont a pasX", () => {
  const pos = autoLayout(["a", "b", "c", "d"], OPTS); // 2x2
  assert.equal(pos.get("b").x - pos.get("a").x, OPTS.pasX);
  assert.equal(pos.get("c").y - pos.get("a").y, OPTS.pasY);
});

test("DETERMINISTE : meme entree -> meme sortie (pas d'aleatoire cache)", () => {
  const slugs = ["jarvis", "claudette", "cm", "vera"];
  const a = autoLayout(slugs, OPTS);
  const b = autoLayout(slugs, OPTS);
  assert.deepEqual([...a.entries()], [...b.entries()]);
});

test("l'ordre des slugs commande le placement (stable, suit state.order)", () => {
  const p1 = autoLayout(["jarvis", "claudette", "cm", "vera"], OPTS);
  const p2 = autoLayout(["jarvis", "claudette", "cm", "vera"], OPTS);
  assert.deepEqual(p1.get("cm"), p2.get("cm"));
  // Deplacer un slug dans la liste change SA case (placement par index).
  const p3 = autoLayout(["cm", "jarvis", "claudette", "vera"], OPTS);
  assert.notDeepEqual(p3.get("cm"), p1.get("cm"));
});

test("grille carree centree : 4 agents -> 2x2 autour du centre", () => {
  const pos = autoLayout(["a", "b", "c", "d"], OPTS);
  // centre (500,350), demi-pas (150,90) : les quatre cases entourent le centre.
  assert.deepEqual(pos.get("a"), { x: 350, y: 260 });
  assert.deepEqual(pos.get("b"), { x: 650, y: 260 });
  assert.deepEqual(pos.get("c"), { x: 350, y: 440 });
  assert.deepEqual(pos.get("d"), { x: 650, y: 440 });
});

// ---------------------------------------------------------------------------
// LOT 2 : ROUTAGE ORTHOGONAL DES ARETES + FRAICHEUR (plein / pointille).
//
// Les aretes du graphe de communication se routent a angle droit (jamais en
// biais - c'est le langage brutaliste de Berlioz). Une arete diagonale prend une
// route en Z (horizontal-vertical-horizontal au milieu) ; les COUDES sont des
// jonctions, marquees d'un carre vermillon. Deux noeuds alignes -> segment droit,
// aucune jonction. La fonction est PURE et testee ici ; le pixel (regression +
// oracle) juge le rendu.
// ---------------------------------------------------------------------------

test("routage : aretes alignees (meme y) -> segment droit, aucune jonction", () => {
  const r = routerArete({ x: 100, y: 200 }, { x: 400, y: 200 });
  assert.deepEqual(r.points, [{ x: 100, y: 200 }, { x: 400, y: 200 }]);
  assert.equal(r.jonctions.length, 0);
});

test("routage : aretes alignees (meme x) -> segment droit vertical, aucune jonction", () => {
  const r = routerArete({ x: 100, y: 50 }, { x: 100, y: 300 });
  assert.deepEqual(r.points, [{ x: 100, y: 50 }, { x: 100, y: 300 }]);
  assert.equal(r.jonctions.length, 0);
});

test("routage : arete diagonale -> route en Z (H-V-H) avec 2 jonctions au milieu", () => {
  const r = routerArete({ x: 100, y: 100 }, { x: 500, y: 300 });
  // coude au milieu en X (300) : (100,100)->(300,100)->(300,300)->(500,300).
  assert.deepEqual(r.points, [
    { x: 100, y: 100 },
    { x: 300, y: 100 },
    { x: 300, y: 300 },
    { x: 500, y: 300 },
  ]);
  assert.deepEqual(r.jonctions, [{ x: 300, y: 100 }, { x: 300, y: 300 }]);
});

test("STRUCTUREL : chaque segment du routage est orthogonal (horizontal OU vertical)", () => {
  const cas = [
    [{ x: 0, y: 0 }, { x: 100, y: 0 }],
    [{ x: 0, y: 0 }, { x: 0, y: 100 }],
    [{ x: 0, y: 0 }, { x: 120, y: 80 }],
    [{ x: 50, y: 200 }, { x: 10, y: 20 }],
    [{ x: 640, y: 260 }, { x: 340, y: 460 }],
  ];
  for (const [a, b] of cas) {
    const { points } = routerArete(a, b);
    assert.deepEqual(points[0], a, "la route part de a");
    assert.deepEqual(points[points.length - 1], b, "la route arrive en b");
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1];
      const q = points[i];
      assert.ok(p.x === q.x || p.y === q.y, `segment non orthogonal : ${JSON.stringify(p)} -> ${JSON.stringify(q)}`);
    }
  }
});

test("fraicheur : trafic RECENT -> plein ; ancien ou absent -> pointille", () => {
  const now = 1_000_000;
  const fenetre = 5000;
  assert.equal(styleArete("a\tb", { "a\tb": now - 1000 }, now, fenetre), "plein");
  assert.equal(styleArete("a\tb", { "a\tb": now - 9000 }, now, fenetre), "pointille");
  assert.equal(styleArete("a\tb", {}, now, fenetre), "pointille");
  // Sans source de trafic (lot 2 : le buffer arrive au lot 3) -> tout pointille.
  assert.equal(styleArete("a\tb", null, now, fenetre), "pointille");
});

// ---------------------------------------------------------------------------
// LOT 3 : interpolation le long du trace (le point vermillon qui circule).
// pointSurTrajet(points, t) rend le point a la fraction t (0..1) de la LONGUEUR
// de la polyligne routee - pas de l'index de segment : sur une L, le milieu par
// longueur doit tomber au bon endroit, pas au coude par erreur.
// ---------------------------------------------------------------------------

test("pointSurTrajet : t=0 -> depart, t=1 -> arrivee, t=0.5 -> milieu (segment droit)", () => {
  const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
  assert.deepEqual(pointSurTrajet(pts, 0), { x: 0, y: 0 });
  assert.deepEqual(pointSurTrajet(pts, 1), { x: 100, y: 0 });
  assert.deepEqual(pointSurTrajet(pts, 0.5), { x: 50, y: 0 });
});

test("pointSurTrajet : sur une L (longueur totale 200), interpolation PAR LONGUEUR", () => {
  const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }]; // 100 + 100
  assert.deepEqual(pointSurTrajet(pts, 0.5), { x: 100, y: 0 }); // pile au coude
  assert.deepEqual(pointSurTrajet(pts, 0.75), { x: 100, y: 50 }); // mi-2e segment
  assert.deepEqual(pointSurTrajet(pts, 0.25), { x: 50, y: 0 }); // mi-1er segment
});

test("pointSurTrajet : t hors [0,1] est borne (pas de depassement)", () => {
  const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
  assert.deepEqual(pointSurTrajet(pts, -0.5), { x: 0, y: 0 });
  assert.deepEqual(pointSurTrajet(pts, 1.5), { x: 100, y: 0 });
});

// ---------------------------------------------------------------------------
// LOT 4 : fusion positions (auto + memorisees), seuil clic/drag, zoom borne.
// ---------------------------------------------------------------------------

test("fusionnerPositions : une position memorisee PRIME, un nouvel agent prend l'auto", () => {
  const auto = new Map([["a", { x: 1, y: 1 }], ["b", { x: 2, y: 2 }], ["c", { x: 3, y: 3 }]]);
  const over = new Map([["b", { x: 9, y: 9 }]]);
  const m = fusionnerPositions(["a", "b", "c"], auto, over);
  assert.deepEqual(m.get("a"), { x: 1, y: 1 }); // pas d'override -> auto
  assert.deepEqual(m.get("b"), { x: 9, y: 9 }); // override memorise prime
  assert.deepEqual(m.get("c"), { x: 3, y: 3 }); // nouvel agent -> auto (placement auto)
});

test("fusionnerPositions : un override d'un agent absent du roster est ignore", () => {
  const auto = new Map([["a", { x: 1, y: 1 }]]);
  const over = new Map([["a", { x: 5, y: 5 }], ["fantome", { x: 0, y: 0 }]]);
  const m = fusionnerPositions(["a"], auto, over);
  assert.deepEqual([...m.keys()], ["a"]);
  assert.deepEqual(m.get("a"), { x: 5, y: 5 });
});

test("depasseSeuil : en-deca = clic (false), au-dela = drag (true)", () => {
  assert.equal(depasseSeuil(2, 2, 5), false); // hypot ~2.83 < 5
  assert.equal(depasseSeuil(5, 5, 5), true); // hypot ~7.07 > 5
});

test("zoomAutourDe : le point sous le curseur garde sa coordonnee MONDE", () => {
  const vue = { x: 10, y: 20, k: 1 };
  const pt = { x: 100, y: 100 };
  const monde = (v) => ({ x: (pt.x - v.x) / v.k, y: (pt.y - v.y) / v.k });
  const avant = monde(vue);
  const v2 = zoomAutourDe(vue, pt, 2, 0.2, 5);
  const apres = monde(v2);
  assert.equal(v2.k, 2);
  assert.ok(Math.abs(apres.x - avant.x) < 1e-9, "x monde fixe sous le curseur");
  assert.ok(Math.abs(apres.y - avant.y) < 1e-9, "y monde fixe sous le curseur");
});

test("zoomAutourDe : le zoom est BORNE (min/max)", () => {
  assert.equal(zoomAutourDe({ x: 0, y: 0, k: 4 }, { x: 0, y: 0 }, 2, 0.2, 5).k, 5);
  assert.equal(zoomAutourDe({ x: 0, y: 0, k: 0.3 }, { x: 0, y: 0 }, 0.5, 0.2, 5).k, 0.2);
});
