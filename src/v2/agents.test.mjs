import test from "node:test";
import assert from "node:assert/strict";
import { equipiersDe, libelleModele, lignesAccueil, poserFiche, poserJauge } from "./agents.ts";

const fiche = (nom, etat, plus = {}) => ({
  nom, etat, type: "travail", dossier: "/x", projet: null, mission: null, parent: null,
  depuis: "2026-12-29T10:00:00+01:00", ...plus,
});
const noms = (l) => l.map((a) => a.nom);

test("t'attend, puis libre, puis démarre, puis travaille", () => {
  const l = [fiche("d", "travaille"), fiche("c", "demarre"), fiche("b", "libre"), fiche("a", "t-attend")];
  assert.deepEqual(noms(lignesAccueil(l)), ["a", "b", "c", "d"]);
});

test("le principal est premier même quand un autre attend, et même éteint", () => {
  for (const etat of ["travaille", "eteint"]) {
    const l = [fiche("a", "t-attend"), fiche("jarvis", etat, { type: "principal" })];
    assert.deepEqual(noms(lignesAccueil(l)), ["jarvis", "a"]);
  }
});

test("un agent éteint quitte l'accueil, une mission interrompue y reste en alerte", () => {
  const l = [fiche("a", "eteint"), fiche("b", "t-attend"), fiche("c", "interrompu")];
  assert.deepEqual(noms(lignesAccueil(l)), ["c", "b"]);
});

test("à état égal, le plus ancien passe devant, quel que soit le fuseau écrit", () => {
  const l = [
    fiche("recent", "t-attend", { depuis: "2026-12-29T09:30:00Z" }),
    fiche("ancien", "t-attend", { depuis: "2026-12-29T10:00:00+01:00" }),
  ];
  assert.deepEqual(noms(lignesAccueil(l)), ["ancien", "recent"]);
});

test("le tri ne touche pas la liste reçue", () => {
  const l = [fiche("b", "travaille"), fiche("a", "t-attend")];
  lignesAccueil(l);
  assert.deepEqual(noms(l), ["b", "a"]);
});

test("une fiche sans jauge garde la dernière jauge connue, une fiche neuve s'ajoute", () => {
  const jauge = { contexte_pct: 38, modele: "Opus 5.6", effort: "high" };
  let l = poserJauge([fiche("a", "libre")], "a", jauge);
  l = poserFiche(l, fiche("a", "travaille"));
  assert.equal(l[0].etat, "travaille");
  assert.deepEqual(l[0].jauge, jauge);
  assert.deepEqual(noms(poserFiche(l, fiche("b", "libre"))), ["a", "b"]);
});

test("les équipiers d'un agent, sans les éteints ni ceux d'un autre", () => {
  const l = [
    fiche("a.r-1", "libre", { parent: "a" }),
    fiche("a.r-2", "eteint", { parent: "a" }),
    fiche("b.r-1", "libre", { parent: "b" }),
  ];
  assert.deepEqual(noms(equipiersDe(l, "a")), ["a.r-1"]);
});

test("le modèle se dit en français, rien quand il n'est pas mesuré", () => {
  assert.equal(libelleModele({ contexte_pct: 1, modele: "Opus 5.6", effort: "high" }), "Opus 5.6 · haut");
  assert.equal(libelleModele({ contexte_pct: 1, modele: "Haiku 5.5", effort: null }), "Haiku 5.5");
  assert.equal(libelleModele(null), null);
});
