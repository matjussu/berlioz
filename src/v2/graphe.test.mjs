import assert from "node:assert/strict";
import { test } from "node:test";
import { CARTE, cadrer, glissement, liensDe, placer, tracer } from "./graphe-calcul.ts";

const a = (nom, type = "travail", plus = {}) => ({ nom, type, etat: "libre", parent: null, ...plus });
const eq = (nom, parent) => a(nom, "equipier", { parent });
const P = a("p", "principal");
const touche = (u, v) => Math.abs(u.x - v.x) < CARTE.l && Math.abs(u.y - v.y) < CARTE.h;
const sansChevauchement = (positions) => {
  const l = [...positions.entries()];
  assert.ok(l.length > 1, "au moins deux cartes");
  for (const [i, [n, u]] of l.entries()) for (const [m, v] of l.slice(i + 1)) assert.ok(!touche(u, v), `${n} sur ${m}`);
};

test("les traits suivent qui a allumé qui ; un éteint n'en a pas", () => {
  const l = liensDe([P, a("t"), eq("t.e", "t"), eq("t.mort", "t", {}), a("u", "travail", { etat: "eteint" }), eq("u.e", "u")].map((x) => (x.nom === "t.mort" ? { ...x, etat: "eteint" } : x)));
  assert.deepEqual(l, [{ parent: "p", enfant: "t" }, { parent: "t", enfant: "t.e" }]);
});

test("deux agents hors de la hiérarchie n'ont un trait que s'ils se sont écrit, et un seul", () => {
  const l = [P, a("com", "persistant"), a("prod", "persistant"), a("t"), a("off", "persistant", { etat: "eteint" })];
  const base = [{ parent: "p", enfant: "t" }];
  assert.deepEqual(liensDe(l), base);
  const e = (de, vers) => ({ de, vers });
  const voulu = [...base, { parent: "com", enfant: "prod", libre: true }, { parent: "com", enfant: "t", libre: true }];
  assert.deepEqual(liensDe(l, [e("prod", "com"), e("t", "com"), e("com", "prod"), e("t", "p"), e("com", "off"), e("berlioz", "com")]), voulu);
});

test("les persistants se rangent à côté du principal, sans se chevaucher", () => {
  const { positions } = placer([P, a("t"), a("com", "persistant"), a("prod", "persistant"), a("x", "persistant")], {}, new Map());
  for (const n of ["com", "prod", "x"]) assert.equal(positions.get(n).y, positions.get("p").y);
  sansChevauchement(positions);
});

test("un trait entre deux persistants passe au-dessus de la carte qui les sépare", () => {
  const [g, d] = [{ x: -CARTE.l * 1.3, y: 0 }, { x: CARTE.l * 1.3, y: 0 }];
  const t = tracer(g, d, true);
  assert.ok(t.length >= 4 && t.slice(1, -1).every((q) => q.y < -CARTE.h / 2), JSON.stringify(t));
});

test("aucune carte sur une autre, à sept agents", () => {
  const { positions } = placer([P, a("t"), a("u"), a("v"), eq("t.1", "t"), eq("t.2", "t"), eq("u.1", "u")], {}, new Map());
  assert.equal(positions.size, 7);
  sansChevauchement(positions);
});

test("un agent qui s'éteint ne déplace personne, et un nouveau reprend une case libre", () => {
  const avant = placer([P, a("t"), a("u"), a("v")], {}, new Map());
  const apres = placer([P, a("u"), a("v"), a("w")], {}, avant.cases);
  assert.deepEqual(apres.positions.get("u"), avant.positions.get("u"));
  assert.deepEqual(apres.positions.get("v"), avant.positions.get("v"));
  assert.deepEqual(apres.positions.get("w"), avant.positions.get("t"));
});

test("une carte posée à la main reste où elle est, ses équipiers la suivent", () => {
  const debut = placer([P, a("t"), eq("t.1", "t")], {}, new Map());
  const u = debut.positions.get("t");
  const v = debut.positions.get("t.1");
  const { positions } = placer([P, a("t"), eq("t.1", "t")], { t: { x: 900, y: 40 } }, debut.cases);
  assert.deepEqual(positions.get("t"), { x: 900, y: 40 });
  assert.deepEqual(positions.get("t.1"), { x: 900 + v.x - u.x, y: 40 + v.y - u.y });
});

test("un nouveau ne se pose pas sur une carte posée à la main", () => {
  const { positions } = placer([P, a("t"), a("u")], { t: { x: 10, y: 190 } }, new Map());
  sansChevauchement(positions);
});

test("un trait est à angles droits et relie les bords des deux cartes", () => {
  const surBord = (q, c) => Math.abs(q.x - c.x) === CARTE.l / 2 || Math.abs(q.y - c.y) === CARTE.h / 2;
  for (const e of [{ x: 44, y: 156 }, { x: 0, y: 200 }, { x: 350, y: 196 }, { x: -350, y: -300 }, { x: 500, y: 20 }, { x: -500, y: 0 }]) {
    const t = tracer({ x: 0, y: 0 }, e);
    assert.ok(surBord(t[0], { x: 0, y: 0 }) && surBord(t.at(-1), e), JSON.stringify(t));
    for (let i = 1; i < t.length; i++) assert.ok(t[i].x === t[i - 1].x || t[i].y === t[i - 1].y, JSON.stringify(t));
  }
});

test("la vue contient toutes les cartes, sans les grossir", () => {
  const l = [{ x: 0, y: 0 }, { x: 700, y: 400 }, { x: -700, y: 400 }];
  const v = cadrer(l, 1200, 700);
  assert.ok(v.k < 1);
  for (const p of l) {
    assert.ok(v.x + (p.x - CARTE.l / 2) * v.k >= 0 && v.x + (p.x + CARTE.l / 2) * v.k <= 1200);
    assert.ok(v.y + (p.y - CARTE.h / 2) * v.k >= 0 && v.y + (p.y + CARTE.h / 2) * v.k <= 700);
  }
  assert.equal(cadrer([{ x: 0, y: 0 }], 1000, 700).k, 1);
});

test("trop de cartes pour la place : on reste lisible, centré sur la première", () => {
  const l = [{ x: 0, y: 0 }, { x: 700, y: 196 }, { x: -700, y: 196 }];
  const v = cadrer(l, 580, 800);
  assert.equal(v.x, 290);
  assert.equal(v.y, 400);
});

test("une carte sous la fiche glisse juste assez ; visible, elle ne bouge pas", () => {
  const vue = { x: 0, y: 0, k: 1 };
  const bord = (x, visibles) => x + CARTE.l / 2 - glissement(vue, { x, y: 0 }, visibles);
  assert.equal(glissement(vue, { x: 300, y: 0 }, 580), 0);
  assert.ok(bord(900, 580) < 580 && bord(900, 580) > 560);
  // Plus large que la place : son début reste en vue.
  assert.ok(900 - CARTE.l / 2 - glissement(vue, { x: 900, y: 0 }, 100) > 0);
});
