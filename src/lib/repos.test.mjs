// L'ACCUEIL AU REPOS, sous node - refonte V7, lot 1b.
//
// La garantie dure : un agent dont l'activite n'est pas mesuree n'est pas un
// agent silencieux. Levier (ROSTER_SABOTAGE, injecte ici) :
//   repos-non-mesure-silencieux  -> R3 ROUGIT
// Les autres tests jugent les bornes et la forme ; ils restent verts dessous.

import test from "node:test";
import assert from "node:assert/strict";
import { FENETRES, MAX_LIGNES, livres, prochainsRituels, silencieux, lectureRepos } from "./repos.mjs";

const actifs = new Set((process.env.ROSTER_SABOTAGE ?? "").split(",").map((s) => s.trim()));
const sabote = actifs.has("repos-non-mesure-silencieux");

// Une heure LOCALE fixe (les rituels sont a l'heure du poste) : 11/09, 09:00.
const T = new Date(2026, 8, 11, 9, 0, 0).getTime();
const ilYA = (h) => new Date(T - h * 3_600_000).toISOString();
const dans = (h) => new Date(T + h * 3_600_000).toISOString();

test("R1 - livre : dans les 12 dernieres heures, du plus recent au plus ancien", () => {
  const ordres = [
    { order_id: "a", done_at: ilYA(3) },
    { order_id: "b", done_at: ilYA(40) },
    { order_id: "c", done_at: null },
    { order_id: "d", done_at: ilYA(11.9) },
    { order_id: "e", done_at: dans(1) },
  ];
  assert.deepEqual(livres(ordres, T).map((o) => o.order_id), ["a", "d"]);
  assert.equal(FENETRES.livraisonH, 12);
});

test("R2 - prochains rituels : l'heure du moteur, jamais inventee", () => {
  const automations = [
    { slug: "veille", mission: "veille du matin", actif: true, prochaine: dans(2) },
    { slug: "loin", mission: "trop loin", actif: true, prochaine: dans(30) },
    { slug: "eteinte", mission: "inactive", actif: false, prochaine: dans(1) },
    { slug: "sans", mission: "sans prochaine", actif: true, prochaine: null },
    { slug: "passee", mission: "deja passee", actif: true, prochaine: ilYA(1) },
  ];
  const rituels = [
    { slug: "brief", libelle: "Brief", at: "08:30", actif: true },
    { slug: "point", libelle: "Point", at: "10:00", actif: true },
    { slug: "manuel", libelle: "Manuel", at: null, actif: true },
    { slug: "off", libelle: "Off", at: "09:30", actif: false },
    // Une AUTOMATISATION lue dans ritual.list : le moteur les range dans le meme
    // fichier (sidecar/src/rituals/automations.mjs, `data.rituals.push`). Son
    // heure est dans `schedule.at`, pas a la racine : elle ne compte pas deux
    // fois, une comme automatisation et une comme rituel.
    { slug: "auto-dans-rituels", kind: "automation", mission: "doublon", schedule: { type: "daily", at: "10:30" }, actif: true },
  ];
  const r = prochainsRituels(automations, rituels, T);
  assert.deepEqual(r.map((x) => x.slug), ["point", "veille", "brief"], "10:00 aujourd'hui, puis la veille dans 2 h, puis 08:30 demain");
  assert.equal(r.find((x) => x.slug === "brief").heure, "08:30");
  assert.equal(r.find((x) => x.slug === "veille").heure, null);
  assert.equal(FENETRES.rituelsH, 24);
});

test("R3 - un agent NON MESURE n'est pas un agent silencieux", () => {
  const activite = {
    vigie: { mesure: true, entrees: [{ at: ilYA(1) }] },
    dormeur: { mesure: true, entrees: [{ at: ilYA(40) }, { at: ilYA(30) }] },
    inconnu: { mesure: false, entrees: [] },
    // Mesure, mais journal VIDE : on ne sait pas depuis quand il se tait.
    vide: { mesure: true, entrees: [] },
  };
  const s = silencieux(["vigie", "dormeur", "inconnu", "vide"], activite, T, { sabote });
  assert.deepEqual(s.silencieux.map((x) => x.slug), ["dormeur"], `seul l'agent muet depuis 30 h est silencieux (rendu : ${JSON.stringify(s)})`);
  assert.equal(s.silencieux[0].depuis, ilYA(30), "depuis la DERNIERE entree du journal");
  assert.deepEqual(s.nonMesures, ["inconnu", "vide"], "un journal vide ne se range ni parmi les silencieux, ni nulle part : a part");
});

test("R4 - la bande n'existe que si une colonne MESUREE a du contenu", () => {
  const nu = lectureRepos({ ordres: [], automations: [], rituels: [], order: ["inconnu"], activite: { inconnu: { mesure: false } }, t: T });
  assert.equal(nu.affiche, false, "des agents non mesures, seuls, ne font pas une bande");
  assert.deepEqual(nu.nonMesures, ["inconnu"]);
  const un = lectureRepos({ ordres: [{ order_id: "a", done_at: ilYA(2) }], order: [], activite: {}, t: T });
  assert.equal(un.affiche, true);
  assert.equal(MAX_LIGNES, 3);
});
