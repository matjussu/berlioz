// États fins d'un agent (Lot 5), puis LA PAUSE (ordre 2026-09-15-2053) : la clé
// d'état, le libellé commun "En pause" de l'endormi et de l'arrêté, l'erreur par
// sortie en échec, et la ligne d'heure. Logique pure et node-testable, câblée
// ensuite au reducer et aux vues.
//
// GARANTIE RETIRÉE, ET DITE (règle 13). Jusqu'au 15/09, ce vecteur protégeait
// "un endormi ne s'affiche pas comme un arrêté", sous le levier
// endormi-comme-arrete. Matteo a fusionné les deux à l'écran (ordre 2053) : le
// test de falsification de cette distinction est retiré avec elle. La CLÉ reste
// distincte - le sommeil persiste, et Arrêter n'a pas de sens sur un endormi -,
// c'est ce que les tests ci-dessous gardent. Le levier a changé de sens et vit
// dans verify/endormir-ui.verif.mjs.
//
// GARANTIES NEUVES : un crash (health.state "dead") ne se lit pas "En pause" ; la
// ligne d'heure ne lit que stopped_at, jamais l'heure du rendu (levier
// pause-heure-de-rendu, qui doit rougir).

import { test } from "node:test";
import assert from "node:assert/strict";
import { appliquerLifecycle, heureEtat, statutAffiche } from "./etat-agent.mjs";
import { STATUS } from "./status-agent.mjs";
// L'etat d'avatar (micro-fix de l'ecran de pause, 16/09) se teste ici, avec l'etat affiche
// dont il est la figure : pas de fichier neuf a inscrire dans test:unit.
import { etatAvatar } from "./etat-avatar.mjs";
import { ETATS_PAUSE, etatLigne } from "./flotte.mjs";

const base = { slug: "main", status: STATUS.STOPPED };

test("agent.suspendu -> clé endormi, libellé En pause ; la clé reste distincte d'un arrêt", () => {
  const a = appliquerLifecycle(base, { event: "agent.suspendu", params: { raison: "idle" } });
  const s = statutAffiche(a);
  assert.equal(s.cle, "endormi");
  assert.equal(s.libelle, "En pause");
  assert.equal(s.raison, "idle");
  assert.notEqual(s.cle, STATUS.STOPPED, "la donnée reste distincte : seul le libellé est commun");
});

test("stopped SANS suspendu -> clé stopped, aucun libellé dérivé (la puce met En pause)", () => {
  const s = statutAffiche({ slug: "x", status: STATUS.STOPPED });
  assert.equal(s.cle, STATUS.STOPPED);
  assert.equal(s.libelle, undefined);
});

test("agent.reveille efface l'endormi", () => {
  let a = appliquerLifecycle(base, { event: "agent.suspendu", params: { raison: "idle" } });
  a = appliquerLifecycle(a, { event: "agent.reveille", params: {} });
  assert.equal(a.suspendu, null);
  assert.equal(statutAffiche(a).cle, STATUS.STOPPED);
});

test("agent.arrete efface l'endormi ET la file (arrêt explicite, ordre 2onglets)", () => {
  // Depuis un endormi : la fiche doit lire « arrêté », pas « En pause ».
  let a = appliquerLifecycle(base, { event: "agent.suspendu", params: { raison: "idle" } });
  a = appliquerLifecycle(a, { event: "agent.arrete", params: {} });
  assert.equal(a.suspendu, null);
  assert.equal(statutAffiche(a).cle, STATUS.STOPPED);
  // Depuis une file : idem, l'agent n'est plus en file.
  let b = appliquerLifecycle(base, { event: "agent.start-differe", params: { file: 2 } });
  b = appliquerLifecycle(b, { event: "agent.arrete", params: {} });
  assert.equal(b.enFile, null);
  assert.equal(statutAffiche(b).cle, STATUS.STOPPED);
});

test("agent.start-differe -> En file (cold-start au plafond), avec la position", () => {
  const a = appliquerLifecycle(base, { event: "agent.start-differe", params: { raison: "plafond", file: 3 } });
  const s = statutAffiche(a);
  assert.equal(s.cle, "en-file");
  assert.equal(s.libelle, "En file");
  assert.equal(s.position, 3);
});

test("start-differe efface un endormi (l'agent est requis, plus au repos)", () => {
  let a = appliquerLifecycle(base, { event: "agent.suspendu", params: { raison: "idle" } });
  a = appliquerLifecycle(a, { event: "agent.start-differe", params: { file: 1 } });
  assert.equal(a.suspendu, null);
  assert.ok(a.enFile);
});

test("reveil-differe : pas d'effet sur l'état fin (l'agent reste endormi)", () => {
  let a = appliquerLifecycle(base, { event: "agent.suspendu", params: { raison: "idle" } });
  a = appliquerLifecycle(a, { event: "agent.reveil-differe", params: { raison: "RAM" } });
  assert.equal(statutAffiche(a).cle, "endormi");
});

test("SORTIE EN ÉCHEC : stopped et health dead -> erreur, jamais En pause", () => {
  assert.deepEqual(statutAffiche(base, { sante: "dead" }), { cle: STATUS.ERROR, libelle: "Erreur", sortie: true });
  assert.equal(statutAffiche(base, { sante: "stopped" }).cle, STATUS.STOPPED, "sortie 0 ou par signal : une pause");
  assert.equal(statutAffiche(base).cle, STATUS.STOPPED, "santé inconnue : le statut, rien d'inventé");
  // Les états dérivés passent devant : un endormi ou un agent en file n'est pas un crash.
  assert.equal(statutAffiche({ ...base, suspendu: { raison: "idle" } }, { sante: "dead" }).cle, "endormi");
  assert.equal(statutAffiche({ ...base, enFile: { position: 1 } }, { sante: "dead" }).cle, "en-file");
  // Un vivant ne devient pas une erreur sur une santé périmée.
  assert.equal(statutAffiche({ slug: "x", status: STATUS.IDLE }, { sante: "dead" }).cle, STATUS.IDLE);
});

test("drapeau périmé sur agent vivant : ignoré (la garde === STOPPED)", () => {
  const a = { slug: "x", status: STATUS.WORKING, suspendu: { raison: "idle" } };
  assert.equal(statutAffiche(a).cle, STATUS.WORKING);
});

const SORTIE = "2026-09-15T19:40:00.000Z";

test("HEURE : stopped_at mesuré -> l'instant ; sans mesure -> iso null ; en file et vivant -> pas de ligne", () => {
  assert.deepEqual(heureEtat({ ...base, stopped_at: SORTIE }), { prefixe: "En pause", iso: SORTIE });
  assert.deepEqual(heureEtat(base), { prefixe: "En pause", iso: null }, "jamais démarré : le creux, pas une heure");
  assert.deepEqual(heureEtat({ ...base, suspendu: { raison: null } }), { prefixe: "En pause", iso: null }, "endormi restauré du disque");
  assert.deepEqual(heureEtat({ ...base, stopped_at: SORTIE }, { sante: "dead" }), { prefixe: "Erreur", iso: SORTIE });
  assert.deepEqual(
    heureEtat({ slug: "x", status: STATUS.ERROR, stopped_at: SORTIE }),
    { prefixe: "Erreur", iso: null },
    "statut error vivant : aucune heure mesurée, même si un stopped_at traîne",
  );
  assert.equal(heureEtat({ ...base, enFile: { position: 2 } }), null);
  assert.equal(heureEtat({ slug: "x", status: STATUS.IDLE }), null);
});

test("FALSIFICATION pause-heure-de-rendu : sous levier, l'heure manquante devient celle du rendu", () => {
  const maintenant = Date.parse("2026-09-15T21:00:00.000Z");
  const honnete = heureEtat(base, { maintenant });
  const sabote = heureEtat(base, { sabote: true, maintenant });
  assert.equal(honnete.iso, null);
  assert.equal(sabote.iso, new Date(maintenant).toISOString(), "le levier remet le défaut : une heure fabriquée au rendu");
  // Il ne touche qu'à l'heure MANQUANTE : une heure mesurée reste la sienne.
  assert.deepEqual(heureEtat({ ...base, stopped_at: SORTIE }, { sabote: true, maintenant }), { prefixe: "En pause", iso: SORTIE });
});

test("AVATAR : une demande passe devant tout ; arrete, endormi et erreur se dessinent en pause ; tout le reste, en file compris, actif", () => {
  assert.equal(etatAvatar("attente"), "attente");
  assert.deepEqual([...ETATS_PAUSE].sort(), ["arrete", "endormi", "erreur"], "decor : la table de pause de la flotte, que la regle suit");
  for (const e of ETATS_PAUSE) assert.equal(etatAvatar(e), "pause", e);
  for (const e of ["repos", "en-cours", "demarrage", "en-file", null]) assert.equal(etatAvatar(e), "actif", String(e));
});

test("AVATAR depuis l'agent : endormi, arrete et crash en pause ; en file actif, comme la flotte ; une demande attend", () => {
  const arrete = { status: STATUS.STOPPED, stopped_at: "2026-09-16T00:00:00Z" };
  assert.equal(etatAvatar(etatLigne({ ...arrete, suspendu: { raison: "idle" } })), "pause", "endormi");
  assert.equal(etatAvatar(etatLigne(arrete)), "pause", "arrete");
  assert.equal(etatAvatar(etatLigne(arrete, { sante: "dead" })), "pause", "sortie en echec : Erreur au libelle, pause a l'avatar");
  assert.equal(etatAvatar(etatLigne({ status: STATUS.STOPPED, enFile: { position: 1 } })), "actif", "en file");
  assert.equal(etatAvatar(etatLigne(arrete, { demandes: 1 })), "attente", "une demande passe devant la pause");
  assert.equal(etatAvatar(etatLigne({ status: STATUS.IDLE })), "actif", "au repos");
});

test("FALSIFICATION avatar-pause-dessine-disponible : sous levier, un agent en pause se dessine actif", () => {
  for (const e of ETATS_PAUSE) assert.equal(etatAvatar(e, { sabote: true }), "actif", e);
  assert.equal(etatAvatar("attente", { sabote: true }), "attente", "le levier ne touche que la pause");
  assert.notEqual(etatAvatar("endormi", { sabote: true }), etatAvatar("endormi"), "le levier change le rendu que le test AVATAR exige : il le fait rougir");
});

// ---- GARDE MÉMOIRE (ordre 2026-09-16-1350, PR 3, décision Matteo du 16/09) ----
// Avant, un refus mémoire ne se voyait nulle part (mesure du 16/09 : l'écran restait
// « en pause ») et la file ne disait pas pourquoi l'agent attendait.

test("start-differe raison memoire -> en file, avec la raison et la mesure ; plafond par défaut", () => {
  const m = statutAffiche(appliquerLifecycle(base, { event: "agent.start-differe", params: { raison: "memoire", file: 1, dispo: 600, plancher: 800 } }));
  assert.equal(m.cle, "en-file");
  assert.equal(m.raison, "memoire");
  assert.equal(m.dispo, 600);
  assert.equal(m.plancher, 800);
  const p = statutAffiche(appliquerLifecycle(base, { event: "agent.start-differe", params: { file: 2 } }));
  assert.equal(p.raison, "plafond", "un event sans raison (moteur plus ancien) reste le plafond");
  assert.equal(p.dispo, null);
});

test("start-refuse -> motif de refus posé sur l'état, la CLÉ ne change pas (puces, flotte, gestes intacts)", () => {
  const a = appliquerLifecycle(base, { event: "agent.start-refuse", params: { raison: "memoire", dispo: 300, plancher: 800 } });
  const s = statutAffiche(a);
  assert.equal(s.cle, STATUS.STOPPED);
  assert.deepEqual(s.refus, { dispo: 300, plancher: 800 });
  assert.equal(etatLigne(a), "arrete", "la flotte lit toujours un agent en pause");
  // Sur un endormi dont le réveil est refusé, et sur une sortie en échec relancée : le motif suit.
  const e = statutAffiche({ ...a, suspendu: { raison: "idle" } });
  assert.equal(e.cle, "endormi");
  assert.deepEqual(e.refus, { dispo: 300, plancher: 800 });
  const d = statutAffiche(a, { sante: "dead" });
  assert.equal(d.cle, STATUS.ERROR);
  assert.deepEqual(d.refus, { dispo: 300, plancher: 800 });
});

test("le refus s'efface : mise en file ensuite, et jamais lu sur un agent vivant", () => {
  let a = appliquerLifecycle(base, { event: "agent.start-refuse", params: { dispo: 300, plancher: 800 } });
  a = appliquerLifecycle(a, { event: "agent.start-differe", params: { raison: "memoire", file: 1, dispo: 500, plancher: 800 } });
  assert.equal(a.refusMemoire, null);
  assert.equal(statutAffiche(a).refus, undefined);
  const vivant = statutAffiche({ slug: "x", status: STATUS.IDLE, refusMemoire: { dispo: 300, plancher: 800 } });
  assert.equal(vivant.cle, STATUS.IDLE);
  assert.equal(vivant.refus, undefined, "drapeau périmé sur un vivant : ignoré");
  // Sans refus, la forme d'avant reste exacte (aucun champ ajouté).
  assert.deepEqual(statutAffiche(base, { sante: "dead" }), { cle: STATUS.ERROR, libelle: "Erreur", sortie: true });
});

test("start-refuse remplace une mise en file (le moteur a refusé au drain)", () => {
  let a = appliquerLifecycle(base, { event: "agent.start-differe", params: { raison: "memoire", file: 1, dispo: 600, plancher: 800 } });
  a = appliquerLifecycle(a, { event: "agent.start-refuse", params: { dispo: 600, plancher: 800 } });
  assert.equal(a.enFile, null);
  assert.equal(statutAffiche(a).cle, STATUS.STOPPED);
  assert.deepEqual(statutAffiche(a).refus, { dispo: 600, plancher: 800 });
});
