import test from "node:test";
import assert from "node:assert/strict";
import { depasseSeuil, pointSurTrajet, zoomAutourDe } from "./graphe-vue.ts";
import { prochainReveil, pulsesActifs, traficDepuisPulses } from "./pulse-graphe.ts";

test("le point avance selon la longueur du trait, et n'en sort pas", () => {
  const coude = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }];
  assert.deepEqual(pointSurTrajet(coude, 0), { x: 0, y: 0 });
  assert.deepEqual(pointSurTrajet(coude, 0.5), { x: 75, y: 0 });
  assert.deepEqual(pointSurTrajet(coude, 1), { x: 100, y: 50 });
  assert.deepEqual(pointSurTrajet(coude, -0.5), { x: 0, y: 0 });
  assert.deepEqual(pointSurTrajet(coude, 1.5), { x: 100, y: 50 });
});

test("un petit mouvement est un clic, un grand un glisser", () => {
  assert.equal(depasseSeuil(2, 2, 5), false);
  assert.equal(depasseSeuil(5, 5, 5), true);
});

test("le zoom garde le point sous le curseur, et reste borné", () => {
  const curseur = { x: 100, y: 100 };
  const sous = (v) => [(curseur.x - v.x) / v.k, (curseur.y - v.y) / v.k];
  const vue = { x: 10, y: 20, k: 1 };
  const apres = zoomAutourDe(vue, curseur, 2, 0.2, 5);
  assert.equal(apres.k, 2);
  assert.deepEqual(sous(apres), sous(vue));
  assert.equal(zoomAutourDe({ ...vue, k: 4 }, curseur, 2, 0.2, 5).k, 5);
  assert.equal(zoomAutourDe({ ...vue, k: 0.3 }, curseur, 0.5, 0.2, 5).k, 0.2);
});

test("les deux sens d'un échange sont le même trait, et le dernier passage compte", () => {
  const passages = [{ id: "1", from: "b", to: "a", at: 100 }, { id: "2", from: "a", to: "b", at: 300 }];
  assert.deepEqual(traficDepuisPulses(passages), { "a\tb": 300 });
  assert.deepEqual(pulsesActifs(passages, 400, 200).map((p) => p.id), ["2"]);
});

test("le graphe ne se redessine que pour un point qui court ou un trait qui s'éteint", () => {
  const durees = { dureeMs: 2800, fenetreMs: 8000 };
  const p = [{ id: "1", from: "a", to: "b", at: 1000 }];
  assert.deepEqual(prochainReveil([], 5000, durees), { enCourse: false, dansMs: null });
  assert.deepEqual(prochainReveil(p, 1100, durees), { enCourse: true, dansMs: 7901 });
  assert.deepEqual(prochainReveil(p, 4000, durees), { enCourse: false, dansMs: 5001 });
  assert.deepEqual(prochainReveil(p, 9001, durees), { enCourse: false, dansMs: null });
  assert.equal(prochainReveil([...p, { id: "2", from: "a", to: "c", at: 3000 }], 5000, durees).dansMs, 4001);
});
