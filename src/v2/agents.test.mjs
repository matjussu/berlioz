import test from "node:test";
import assert from "node:assert/strict";
import { dernierGeste, equipiersDe, libelleModele, lignesAccueil, nomCourt, poserFiche, poserGeste, poserJauge } from "./agents.ts";

const fiche = (nom, etat, plus = {}) => ({
  nom, etat, type: "travail", dossier: "/x", projet: null, mission: null, parent: null,
  depuis: "2026-12-29T10:00:00+01:00", ...plus,
});
const noms = (l) => l.map((a) => a.nom);
const tetes = (l) => lignesAccueil(l).map((x) => x.agent.nom);
const equipier = (nom, parent, etat) => fiche(nom, etat, { type: "equipier", parent });

test("t'attend, puis libre, puis démarre, puis travaille", () => {
  const l = [fiche("d", "travaille"), fiche("c", "demarre"), fiche("b", "libre"), fiche("a", "t-attend")];
  assert.deepEqual(tetes(l), ["a", "b", "c", "d"]);
});

test("le principal est premier même quand un autre attend, et même éteint", () => {
  for (const etat of ["travaille", "eteint"]) {
    const l = [fiche("a", "t-attend"), fiche("principal", etat, { type: "principal" })];
    assert.deepEqual(tetes(l), ["principal", "a"]);
  }
});

test("un agent éteint quitte l'accueil, une mission interrompue y reste en alerte", () => {
  const l = [fiche("a", "eteint"), fiche("b", "t-attend"), fiche("c", "interrompu")];
  assert.deepEqual(tetes(l), ["c", "b"]);
});

test("à état égal, le plus ancien passe devant, quel que soit le fuseau écrit", () => {
  const l = [
    fiche("recent", "t-attend", { depuis: "2026-12-29T09:30:00Z" }),
    fiche("ancien", "t-attend", { depuis: "2026-12-29T10:00:00+01:00" }),
  ];
  assert.deepEqual(tetes(l), ["ancien", "recent"]);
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

test("le modèle et son effort se lisent, rien quand il n'est pas mesuré", () => {
  assert.equal(libelleModele({ contexte_pct: 1, modele: "Opus 5.6", effort: "high" }), "Opus 5.6 · high");
  assert.equal(libelleModele({ contexte_pct: 1, modele: "Haiku 5.5", effort: null }), "Haiku 5.5");
  assert.equal(libelleModele(null), null);
});

test("un équipier se range sous son agent et ne le fait pas monter quand il attend un ordre", () => {
  const l = [equipier("b.r-1", "b", "libre"), fiche("b", "travaille"), fiche("a", "libre")];
  const lignes = lignesAccueil(l);
  assert.deepEqual(lignes.map((x) => [x.agent.nom, noms(x.equipiers)]), [["a", []], ["b", ["b.r-1"]]]);
});

test("un équipier qui attend l'utilisateur fait monter la ligne de son agent", () => {
  assert.deepEqual(tetes([equipier("b.r-1", "b", "t-attend"), fiche("b", "travaille"), fiche("a", "libre")]), ["b", "a"]);
});

test("un équipier dont l'agent n'est plus à l'écran garde sa ligne", () => {
  assert.deepEqual(tetes([equipier("b.r-1", "b", "libre"), fiche("b", "eteint")]), ["b.r-1"]);
});

test("un équipier se nomme sans répéter son agent", () => {
  assert.equal(nomCourt(equipier("boutique-5.maquettiste-1", "boutique-5", "libre")), "maquettiste-1");
  assert.equal(nomCourt(fiche("boutique-5", "libre")), "boutique-5");
});

test("un geste s'ajoute au bon agent, ceux de plus de dix minutes sortent", () => {
  const g = (heure, sens) => ({ heure, sens });
  const vieux = g("2026-12-29T10:00:00+01:00", "lecture");
  const garde = g("2026-12-29T10:05:00+01:00", "ecriture");
  const neuf = g("2026-12-29T09:11:00Z", "commit");
  const l = poserGeste([fiche("a", "travaille", { activite: [vieux, garde] }), fiche("b", "libre")], "a", neuf);
  assert.deepEqual(l[0].activite, [garde, neuf]);
  assert.equal(l[1].activite, undefined);
  assert.equal(dernierGeste(l), Date.parse(neuf.heure));
  assert.deepEqual(poserFiche(l, fiche("a", "libre"))[0].activite, [garde, neuf]);
});
