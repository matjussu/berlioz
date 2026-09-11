// Vecteur de la barre d'etat 1n et du detail du contexte 1q + 1r (lot 2c) :
// l'etat de chaque cellule, les compteurs separes, le damier, le chronometre ;
// et les deux garanties nouvelles sous leur levier, qui doivent rougir.

import { test } from "node:test";
import assert from "node:assert/strict";
import { CASES_DAMIER, cellulesBarre, chronometre, compteursSession, damierContexte } from "./barre-etat.mjs";

const OBSERVE = {
  busy: true,
  model: "claude-demande-echo",
  model_usage: { primary: "claude-monte-reel" },
  subagents: { running: [{ id: "a" }, { id: "b" }], finished: 0 },
  plan: { total: 7, faits: 2, etape: 3, en_cours: "Câblage du connecteur", sous_agent_masque: false },
  context: { source: "mesure", percent: 62.4, total_tokens: 124000, window: 200000, usage_detail: {} },
};
const par = (cellules) => Object.fromEntries(cellules.map((c) => [c.cle, c]));

test("B1 rien de mesure : cinq creux, et le tour sans objet (au repos, il n'y a pas de tour)", () => {
  const c = par(cellulesBarre({ observed: null }));
  assert.deepEqual(Object.keys(c), ["contexte", "modele", "plan", "sous-agents", "canal", "tour"]);
  for (const k of ["contexte", "modele", "plan", "sous-agents", "canal"]) {
    assert.equal(c[k].etat, "non-mesure", k);
    assert.equal(c[k].valeur, null, `${k} : pas de valeur, surtout pas 0`);
  }
  assert.deepEqual([c.tour.etat, c.tour.valeur], ["sans-objet", "aucun"]);
});

test("B2 tout mesure : pourcentage, modele REEL, plan en pas / total, sous-agents, canal, tour en direct", () => {
  const debut = "2026-09-11T10:00:00.000Z";
  const c = par(
    cellulesBarre({
      enCours: true,
      observed: OBSERVE,
      canal: { connector: "tg:jarvis_bot", down: true },
      tourDebut: debut,
      maintenant: Date.parse(debut) + 161_000,
    }),
  );
  assert.deepEqual([c.contexte.etat, c.contexte.valeur, c.contexte.ratio], ["mesure", 62, 0.624]);
  assert.equal(c.modele.valeur, "claude-monte-reel", "le modele reellement monte, pas l'echo");
  assert.deepEqual([c.plan.valeur, c.plan.enCours], ["3/7", "Câblage du connecteur"]);
  assert.equal(c["sous-agents"].valeur, 2);
  assert.deepEqual([c.canal.valeur, c.canal.coupe], ["@jarvis_bot", true]);
  assert.deepEqual([c.tour.etat, c.tour.valeur, chronometre(c.tour.valeur)], ["mesure", 161_000, "02:41"]);
  assert.equal(par(cellulesBarre({ observed: OBSERVE }, { modeleEcho: true })).modele.valeur, "claude-demande-echo", "levier existant barre-modele-echo");
});

test("B3 le tour suit le STATUT du moteur, pas `busy` ; zero sous-agent est une mesure ; un arrete conserve son contexte", () => {
  // `busy` vrai (salve d'outils sans result) mais agent au repos : pas de tour.
  assert.equal(par(cellulesBarre({ enCours: false, observed: OBSERVE, tourDebut: null })).tour.etat, "sans-objet");
  const zero = par(cellulesBarre({ observed: { ...OBSERVE, subagents: { running: [], finished: 3 } } }));
  assert.deepEqual([zero["sous-agents"].etat, zero["sous-agents"].valeur], ["mesure", 0]);
  const sansDebut = par(cellulesBarre({ enCours: true, observed: OBSERVE, tourDebut: null }));
  assert.equal(sansDebut.tour.etat, "non-mesure", "en cours sans debut datable : pas de duree perimee");
  const arrete = par(cellulesBarre({ arrete: true, observed: { ...OBSERVE, busy: false } }));
  assert.deepEqual([arrete.contexte.etat, arrete.contexte.valeur], ["conserve", 124000]);
  assert.deepEqual([arrete.canal.etat, arrete.canal.valeur], ["sans-objet", "en veille"]);
  const planVide = par(cellulesBarre({ observed: { ...OBSERVE, plan: { total: 7, faits: null, etape: null } } }));
  assert.equal(planVide.plan.etat, "non-mesure", "un plan sans pas mesure ne s'invente pas 0/7");
});

test("B4 FALSIFICATION barre-non-mesure-comme-zero : sous levier, le non mesure se rend 0 comme une mesure", () => {
  const propre = par(cellulesBarre({ observed: null }));
  const sabote = par(cellulesBarre({ observed: null }, { sabote: true }));
  assert.equal(propre.modele.etat, "non-mesure");
  assert.deepEqual([sabote.modele.etat, sabote.modele.valeur], ["mesure", 0], "le levier remet le defaut : un zero qui se fait passer pour une mesure");
  // Il ne touche qu'au non mesure : chaque cellule mesuree reste intacte, chaque
  // cellule non mesuree (ici le canal, OBSERVE n'en a pas) devient un 0 mesure.
  const e = { enCours: true, observed: OBSERVE, tourDebut: "2026-09-11T10:00:00.000Z", maintenant: Date.parse("2026-09-11T10:00:05.000Z") };
  const propreTout = cellulesBarre(e);
  const saboteTout = cellulesBarre(e, { sabote: true });
  assert.ok(propreTout.some((c) => c.etat === "non-mesure"), "le decor porte au moins une cellule non mesuree");
  propreTout.forEach((c, i) => {
    if (c.etat === "non-mesure") assert.deepEqual([saboteTout[i].etat, saboteTout[i].valeur], ["mesure", 0], c.cle);
    else assert.deepEqual(saboteTout[i], c, `${c.cle} : intacte sous le levier`);
  });
});

const USAGE = {
  input_tokens: 182000,
  output_tokens: 24300,
  cache_read_input_tokens: 1200000,
  cache_creation_input_tokens: 96000,
  cost_usd: 4.82,
  turns: 37,
  duration_ms: 724000,
};

test("C1 compteurs : cache lu et cache cree SEPARES ; aucun tour -> null", () => {
  assert.deepEqual(compteursSession(USAGE), {
    entree: 182000,
    sortie: 24300,
    cache_lu: 1200000,
    cache_cree: 96000,
    tours: 37,
    duree_ms: 724000,
    cout_usd: 4.82,
  });
  assert.equal(compteursSession({ ...USAGE, turns: 0 }), null, "des zeros ne s'affichent pas comme une mesure");
  assert.equal(compteursSession(undefined), null);
});

test("C2 FALSIFICATION cache-lu-cree-confondus : sous levier, les deux compteurs rendent la meme somme", () => {
  const propre = compteursSession(USAGE);
  const sabote = compteursSession(USAGE, { sabote: true });
  assert.notEqual(propre.cache_lu, propre.cache_cree);
  assert.equal(sabote.cache_lu, 1296000);
  assert.equal(sabote.cache_cree, 1296000, "le levier remet la somme de resumeUsage dans les deux cases");
});

test("D1 damier : 50 cases, une case = fenetre / 50, les quatre plus grosses categories puis Autres, le libre rendu", () => {
  const repartition = {
    categories: [
      { name: "System prompt", tokens: 16000 },
      { name: "System tools", tokens: 28000 },
      { name: "Memory files", tokens: 18000 },
      { name: "Messages", tokens: 62000 },
      { name: "MCP tools", tokens: 4000 },
      { name: "Free space", tokens: 72000 },
    ],
  };
  const d = damierContexte({ repartition, fenetre: 200000 });
  assert.equal(d.unite, 4000, "1 carre = 4K pour une fenetre de 200K, comme la maquette");
  assert.equal(d.cases.length, CASES_DAMIER);
  assert.deepEqual(
    d.legende.map((l) => [l.nom, l.pastille, l.pct]),
    [
      ["Messages", "encre", 31],
      ["System tools", "hachure", 14],
      ["Memory files", "hachure-orange", 9],
      ["System prompt", "orange", 8],
      ["Autres", "cadre", 2],
    ],
  );
  assert.deepEqual(d.legende.at(-1).detail, ["MCP tools"], "rien n'est fondu en silence : Autres dit ce qu'il contient");
  assert.equal(d.cases.filter((c) => c === "encre").length, Math.round(62000 / 4000));
  assert.deepEqual(d.libre, { tokens: 72000, pct: 36 });
  assert.equal(d.cases.filter((c) => c === "libre").length, CASES_DAMIER - d.cases.filter((c) => c !== "libre").length);
  assert.equal(damierContexte({ repartition: null, fenetre: 200000 }), null, "pas de repartition mesuree : pas de damier");
  assert.equal(damierContexte({ repartition, fenetre: null }), null);
  assert.equal(damierContexte({ repartition, fenetre: 1_000_000 }).unite, 20000, "une fenetre d'un million : 20K par case");
});

test("D2 chronometre", () => {
  assert.equal(chronometre(0), "00:00");
  assert.equal(chronometre(161_000), "02:41");
  assert.equal(chronometre(3_761_000), "1:02:41");
});
