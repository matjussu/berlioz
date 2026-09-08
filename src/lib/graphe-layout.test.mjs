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
import { autoLayout } from "./graphe-layout.mjs";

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
