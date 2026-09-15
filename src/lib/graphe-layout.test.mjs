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
  routerEntreCartes,
  routerGraphe,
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
// ROUTAGE ORTHOGONAL BORD A BORD (lot 2 du 08/09, refait au lot 5 V7) + FRAICHEUR.
//
// Le fil part du bord de la carte (un PORT a chaque bout), sort par l'axe
// dominant et coude au milieu. La fonction est PURE et testee ici ; le rendu
// (ports, fil plein au passage d'un echange) est juge par verify/graphe.verif.mjs.
// ---------------------------------------------------------------------------

const CARTE = { l: 222, h: 78 };

test("routage : cartes alignees (meme y) -> segment droit de flanc a flanc", () => {
  const r = routerEntreCartes({ x: 100, y: 200 }, { x: 500, y: 200 }, CARTE);
  assert.deepEqual(r.points, [{ x: 211, y: 200 }, { x: 389, y: 200 }]);
  assert.deepEqual(r.ports, [{ x: 211, y: 200 }, { x: 389, y: 200 }]);
});

test("routage : cartes alignees (meme x) -> segment droit du bas de l'une au haut de l'autre", () => {
  const r = routerEntreCartes({ x: 100, y: 50 }, { x: 100, y: 400 }, CARTE);
  assert.deepEqual(r.points, [{ x: 100, y: 89 }, { x: 100, y: 361 }]);
});

test("routage : ecart surtout horizontal -> sortie par les flancs, coude vertical au milieu", () => {
  const r = routerEntreCartes({ x: 100, y: 100 }, { x: 600, y: 300 }, CARTE);
  // ports (211,100) et (489,300), milieu en X 350.
  assert.deepEqual(r.points, [
    { x: 211, y: 100 },
    { x: 350, y: 100 },
    { x: 350, y: 300 },
    { x: 489, y: 300 },
  ]);
});

test("routage : ecart surtout vertical -> sortie par le bas, coude horizontal au milieu", () => {
  const r = routerEntreCartes({ x: 100, y: 100 }, { x: 200, y: 500 }, CARTE);
  // ports (100,139) et (200,461), milieu en Y 300.
  assert.deepEqual(r.points, [
    { x: 100, y: 139 },
    { x: 100, y: 300 },
    { x: 200, y: 300 },
    { x: 200, y: 461 },
  ]);
});

const CAS_ROUTAGE = [
  [{ x: 0, y: 0 }, { x: 400, y: 0 }],
  [{ x: 0, y: 0 }, { x: 0, y: 400 }],
  [{ x: 0, y: 0 }, { x: 420, y: 180 }],
  [{ x: 50, y: 600 }, { x: 10, y: 20 }],
  [{ x: 640, y: 260 }, { x: 320, y: 460 }],
  [{ x: 900, y: 100 }, { x: 100, y: 180 }],
];

/** Le point est-il sur le bord de la carte centree en c ? */
const surLeBord = (p, c) =>
  (Math.abs(p.x - c.x) === CARTE.l / 2 && Math.abs(p.y - c.y) <= CARTE.h / 2) ||
  (Math.abs(p.y - c.y) === CARTE.h / 2 && Math.abs(p.x - c.x) <= CARTE.l / 2);

test("STRUCTUREL : chaque segment est orthogonal, et le fil va du bord de a au bord de b", () => {
  for (const [a, b] of CAS_ROUTAGE) {
    const { points, ports } = routerEntreCartes(a, b, CARTE);
    assert.deepEqual(points[0], ports[0], "la route part du port de a");
    assert.deepEqual(points[points.length - 1], ports[1], "la route arrive au port de b");
    assert.ok(surLeBord(ports[0], a), `port de depart hors du bord de a : ${JSON.stringify(ports[0])}`);
    assert.ok(surLeBord(ports[1], b), `port d'arrivee hors du bord de b : ${JSON.stringify(ports[1])}`);
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1];
      const q = points[i];
      assert.ok(p.x === q.x || p.y === q.y, `segment non orthogonal : ${JSON.stringify(p)} -> ${JSON.stringify(q)}`);
    }
  }
});

test("SENS : la route de b vers a est la route de a vers b parcourue a rebours", () => {
  // Graph.tsx route toujours la paire canonique et inverse la progression du
  // paquet quand l'echange va dans l'autre sens. Le paquet ne part de l'emetteur
  // que si les deux routes sont le meme trace.
  for (const [a, b] of CAS_ROUTAGE) {
    assert.deepEqual(routerEntreCartes(b, a, CARTE).points, [...routerEntreCartes(a, b, CARTE).points].reverse());
    // Avec des ports decales, a condition d'echanger les decalages avec les bouts.
    assert.deepEqual(
      routerEntreCartes(b, a, CARTE, { decalageA: 7, decalageB: -13 }).points,
      [...routerEntreCartes(a, b, CARTE, { decalageA: -13, decalageB: 7 }).points].reverse(),
    );
  }
});

// --- plusieurs fils sur un meme cote (lot 5, routerGraphe) ---
// L'etoile de verify/graphe.verif.mjs telle que l'auto-layout la pose a 1440 x 900.
const ETOILE = new Map([
  ["claudette", { x: 560, y: 385 }],
  ["cm", { x: 880, y: 385 }],
  ["jarvis", { x: 560, y: 585 }],
  ["vera", { x: 880, y: 585 }],
]);
const ARETES_ETOILE = [
  ["claudette", "jarvis"],
  ["cm", "jarvis"],
  ["jarvis", "vera"],
];

test("routerGraphe : un seul fil par cote -> port au milieu, la route de routerEntreCartes", () => {
  const r = routerGraphe([["claudette", "jarvis"]], ETOILE, CARTE);
  assert.deepEqual(r.get("claudette\tjarvis"), routerEntreCartes(ETOILE.get("claudette"), ETOILE.get("jarvis"), CARTE));
});

test("routerGraphe : deux fils sur le meme flanc ne partagent pas leur port et ne se croisent pas en sortant", () => {
  // Le cas vu sur la premiere capture du lot 5 : jarvis vers cm (au-dessus) et vers vera (a sa hauteur),
  // tous deux par son flanc droit.
  const r = routerGraphe(ARETES_ETOILE, ETOILE, CARTE);
  const versCm = r.get("cm\tjarvis").ports[1]; // bout jarvis
  const versVera = r.get("jarvis\tvera").ports[0]; // bout jarvis
  assert.equal(versCm.x, versVera.x, "meme flanc de jarvis");
  assert.ok(versCm.y < versVera.y, `le fil qui monte vers cm prend le port du haut (${versCm.y} / ${versVera.y})`);
  assert.equal(versVera.y - versCm.y, CARTE.h / 3, "deux ports repartis au tiers de la hauteur");
});

test("STRUCTUREL routerGraphe : ports sur le bord, segments orthogonaux, jamais deux fils sur un meme port", () => {
  const positions = new Map([
    ["a", { x: 0, y: 0 }],
    ["b", { x: 320, y: 0 }],
    ["c", { x: 320, y: 200 }],
    ["d", { x: 320, y: -200 }],
    ["e", { x: 0, y: 400 }],
    ["f", { x: -320, y: 40 }],
  ]);
  // a sort par son flanc droit vers b, c et d : trois fils sur un meme cote.
  const aretes = [["a", "b"], ["a", "c"], ["a", "d"], ["a", "e"], ["a", "f"], ["b", "c"], ["c", "e"]];
  const r = routerGraphe(aretes, positions, CARTE);
  assert.equal(r.size, aretes.length);
  const pris = new Set();
  for (const [cle, { points, ports }] of r) {
    const [x, y] = cle.split("\t");
    assert.ok(surLeBord(ports[0], positions.get(x)), `${cle} : port de depart hors du bord`);
    assert.ok(surLeBord(ports[1], positions.get(y)), `${cle} : port d'arrivee hors du bord`);
    for (let i = 1; i < points.length; i++) {
      assert.ok(points[i - 1].x === points[i].x || points[i - 1].y === points[i].y, `${cle} : segment non orthogonal`);
    }
    for (const p of ports) {
      const k = `${p.x},${p.y}`;
      assert.ok(!pris.has(k), `${cle} : le port ${k} est deja celui d'un autre fil`);
      pris.add(k);
    }
  }
});

test("routerGraphe : l'ordre des aretes ne change aucune route", () => {
  const r1 = routerGraphe(ARETES_ETOILE, ETOILE, CARTE);
  const r2 = routerGraphe([...ARETES_ETOILE].reverse(), ETOILE, CARTE);
  assert.deepEqual([...r2.entries()].sort(), [...r1.entries()].sort());
});

test("routerGraphe : une arete dont un bout n'a pas de position n'est pas routee (rien d'invente)", () => {
  const r = routerGraphe([["claudette", "fantome"], ...ARETES_ETOILE], ETOILE, CARTE);
  assert.equal(r.has("claudette\tfantome"), false);
  assert.equal(r.size, ARETES_ETOILE.length);
  // et le bout fantome ne decale pas les ports de claudette
  assert.deepEqual(r.get("claudette\tjarvis"), routerGraphe(ARETES_ETOILE, ETOILE, CARTE).get("claudette\tjarvis"));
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
