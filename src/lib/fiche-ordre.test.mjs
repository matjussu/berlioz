// LA FICHE D'ORDRE NE SE FIGE PAS - les preuves hors navigateur (lot 3b).
//
// CE QUE CES TESTS PORTENT, et pourquoi ils ne sont pas redondants avec le
// vecteur navigateur :
//
//   - La garantie D (la fiche suit la liste) est exercee EN VRAI par
//     `verify/fiche-ordre.verif.mjs`, qui clot un ordre par la socket de la
//     page pendant que sa fiche est ouverte. Ici on en tient la forme pure.
//
//   - La garantie E (la fiche ne survit pas a son referent) N'EST PAS
//     EXERCABLE PAR LE NAVIGATEUR, et il faut le dire plutot que de fabriquer
//     un scenario : le bus est en AJOUT SEUL (`tousLesOrdres` derive de
//     `readAllEnvelopes`) et il n'existe AUCUN verbe de retrait d'ordre - grep
//     a zero sur `order.delete|order.retrait|supprimerOrdre|retirerOrdre` dans
//     `sidecar/src/`, le 12/09. Un ordre ne quitte donc jamais la liste.
//     E se prouve ICI, a l'unite, et c'est le seul endroit ou elle PEUT se
//     prouver : on passe une liste qui ne contient plus l'identifiant.

import test from "node:test";
import assert from "node:assert/strict";
import { ficheDeLaListe, avalDeLaFiche } from "./fiche-ordre.mjs";

const ordre = (id, extra = {}) => ({
  order_id: id,
  title: `titre ${id}`,
  project: "berlioz",
  from: "jarvis",
  to: "claudette",
  priority: "normal",
  deadline: null,
  dispatched_at: "2026-09-12T10:00:00Z",
  status: "acked",
  acked_at: "2026-09-12T10:01:00Z",
  blocked: null,
  done_at: null,
  summary: null,
  clos: null,
  depends_on: [],
  aval_bloque: 0,
  aval_ids: [],
  cycle: null,
  amont_inconnu: [],
  merge_sha: null,
  merge_done_at: null,
  head_sha: null,
  sur_main: null,
  ...extra,
});

test("aucune fiche ouverte : l'identifiant nul rend null", () => {
  assert.equal(ficheDeLaListe([ordre("A")], null), null);
  assert.equal(ficheDeLaListe([ordre("A")], ""), null);
});

test("la fiche ouverte est retrouvee dans la liste", () => {
  const a = ordre("A");
  assert.equal(ficheDeLaListe([a, ordre("B")], "A"), a);
});

test("D : la fiche suit la LISTE, pas la copie posee a l'ouverture", () => {
  // L'etat au moment du clic.
  const ouverture = ordre("A");
  // La meme liste, plus tard : l'ordre a ete CLOS pendant que la fiche etait
  // ouverte. C'est un objet NEUF, comme ce que rend `order.list` apres le
  // rechargement declenche par `project.changed`.
  const apresCloture = ordre("A", { clos: { at: "2026-09-12T11:00:00Z", note: null, by: "ui" } });
  const rendu = ficheDeLaListe([apresCloture], "A");
  assert.equal(rendu, apresCloture, "c'est l'objet de la liste qui est rendu");
  assert.notEqual(rendu, ouverture, "ce n'est PAS la copie d'ouverture");
  assert.ok(rendu.clos, "la cloture survenue pendant l'ouverture est visible");
});

test("E : un identifiant qui ne resout plus rend null (la fiche se ferme)", () => {
  // SEUL ENDROIT OU E EST PROUVABLE : aucun verbe ne retire un ordre du bus,
  // donc le navigateur ne peut pas produire ce cas. Ici, si.
  assert.equal(ficheDeLaListe([ordre("B")], "A"), null);
  assert.equal(ficheDeLaListe([], "A"), null);
  assert.equal(ficheDeLaListe(null, "A"), null, "une liste absente n'est pas une liste vide fautive");
});

test("l'aval est derive de la fiche FRAICHE, pas d'une copie perimee", () => {
  // A l'ouverture, A n'avait aucun aval. Depuis, B declare attendre A et le
  // moteur a recalcule `aval_ids` sur A.
  const ouverture = ordre("A");
  const aFrais = ordre("A", { aval_ids: ["B"], aval_bloque: 1 });
  const b = ordre("B", { depends_on: ["A"] });
  const liste = [aFrais, b];

  const fiche = ficheDeLaListe(liste, "A");
  assert.deepEqual(avalDeLaFiche(liste, fiche), [b], "l'aval apparu pendant l'ouverture est vu");
  // Le defaut d'avant : filtrer la liste fraiche avec les aval_ids de la copie.
  assert.deepEqual(avalDeLaFiche(liste, ouverture), [], "temoin du defaut : la copie n'a pas d'aval");
});

test("aval : aucune fiche, ou une fiche sans aval, rend une liste vide", () => {
  assert.deepEqual(avalDeLaFiche([ordre("A")], null), []);
  assert.deepEqual(avalDeLaFiche([ordre("A")], ordre("A")), []);
});

test("FALSIF fiche-figee-a-l-ouverture : sous levier, la COPIE perimee est rendue", () => {
  const ouverture = ordre("A");
  const apresCloture = ordre("A", { clos: { at: "2026-09-12T11:00:00Z", note: null, by: "ui" } });

  // Sans levier : la fraicheur est tenue.
  assert.ok(
    ficheDeLaListe([apresCloture], "A").clos,
    "sans levier, la cloture est visible"
  );
  // Sous levier : on rend la copie d'ouverture, donc l'ecran ment - et le
  // vecteur qui exige "la fiche dit qu'elle est close" DOIT rougir.
  const sousLevier = ficheDeLaListe([apresCloture], "A", { ficheFigeeALOuverture: ouverture });
  assert.equal(sousLevier, ouverture, "sous levier, c'est la copie qui est rendue");
  assert.equal(sousLevier.clos, null, "sous levier, la cloture est invisible : le gel est de retour");
});
