// Vecteur de la barre d'etat 1n et du detail du contexte 1q + 1r (lot 2c, puis
// l'ordre 2026-09-15-2053 sous-lot B) : l'etat de chaque cellule, ce que la barre
// tait, les compteurs separes, le damier ; et les garanties sous leur levier, qui
// doivent rougir.
//
// RETRAITS DU SOUS-LOT B, ET DITS (regle 13). La cellule Tour est retiree de la
// barre (sa duree en direct vit dans le fil) : les assertions du tour, et le test
// D2 du chronometre qui n'avait plus d'appelant, partent avec elle. "Zero
// sous-agent s'ecrit 0" et "arrete sans canal : en veille" etaient des garanties
// d'AFFICHAGE : zero se tait desormais, et le canal absent aussi.

import { test } from "node:test";
import assert from "node:assert/strict";
import { CASES_DAMIER, cellulesBarre, compteursSession, damierContexte } from "./barre-etat.mjs";

const OBSERVE = {
  busy: true,
  model: "claude-demande-echo",
  model_usage: { primary: "claude-monte-reel" },
  subagents: { running: [{ id: "a" }, { id: "b" }], finished: 0 },
  plan: { total: 7, faits: 2, etape: 3, en_cours: "Câblage du connecteur", sous_agent_masque: false },
  context: { source: "mesure", percent: 62.4, total_tokens: 124000, window: 200000, usage_detail: {} },
};
const CANAL = { connector: "tg:jarvis_bot", down: true };
const par = (cellules) => Object.fromEntries(cellules.map((c) => [c.cle, c]));
const cles = (cellules) => cellules.map((c) => c.cle).join(",");

test("B1 rien de mesure : contexte et modele restent, en creux ; plan, sous-agents et canal se taisent ; plus de tour", () => {
  const cellules = cellulesBarre({ observed: null });
  assert.equal(cles(cellules), "contexte,modele");
  for (const c of cellules) {
    assert.equal(c.etat, "non-mesure", c.cle);
    assert.equal(c.valeur, null, `${c.cle} : pas de valeur, surtout pas 0`);
  }
});

test("B2 tout mesure : pourcentage, modele REEL, plan en pas / total, sous-agents, canal coupe ; jamais de tour", () => {
  const cellules = cellulesBarre({ observed: OBSERVE, canal: CANAL });
  assert.equal(cles(cellules), "contexte,modele,plan,sous-agents,canal", "l'ordre de la maquette, sans tour");
  const c = par(cellules);
  assert.deepEqual([c.contexte.etat, c.contexte.valeur, c.contexte.ratio], ["mesure", 62, 0.624]);
  assert.equal(c.modele.valeur, "claude-monte-reel", "le modele reellement monte, pas l'echo");
  assert.deepEqual([c.plan.valeur, c.plan.enCours], ["3/7", "Câblage du connecteur"]);
  assert.equal(c["sous-agents"].valeur, 2);
  assert.deepEqual([c.canal.valeur, c.canal.coupe], ["@jarvis_bot", true]);
  assert.equal(par(cellulesBarre({ observed: OBSERVE }, { modeleEcho: true })).modele.valeur, "claude-demande-echo", "levier existant barre-modele-echo");
});

test("B3 ce qui se tait : zero sous-agent, plan sans pas, plan absent, pas de canal (vivant ou arrete) ; un canal non coupe reste", () => {
  assert.equal(cles(cellulesBarre({ observed: { ...OBSERVE, subagents: { running: [], finished: 3 } } })), "contexte,modele,plan", "zero sous-agent se tait");
  assert.equal(cles(cellulesBarre({ observed: { ...OBSERVE, subagents: undefined } })), "contexte,modele,plan", "sous-agents non mesures : se taisent aussi");
  assert.equal(cles(cellulesBarre({ observed: { ...OBSERVE, plan: { total: 7, faits: null, etape: null } } })), "contexte,modele,sous-agents", "un plan sans pas mesure ne s'invente pas 0/7, il se tait");
  assert.equal(cles(cellulesBarre({ observed: { ...OBSERVE, plan: null } })), "contexte,modele,sous-agents");
  const arrete = cellulesBarre({ arrete: true, observed: { ...OBSERVE, busy: false, subagents: { running: [] } } });
  assert.equal(cles(arrete), "contexte,modele,plan", "arrete sans canal : plus de 'en veille'");
  assert.deepEqual([par(arrete).contexte.etat, par(arrete).contexte.valeur], ["conserve", 124000]);
  const vivantCanal = par(cellulesBarre({ observed: OBSERVE, canal: { connector: "tg:jarvis_bot" } }));
  assert.deepEqual([vivantCanal.canal.valeur, vivantCanal.canal.coupe], ["@jarvis_bot", false], "un canal non coupe reste affiche");
});

test("B4 FALSIFICATION barre-non-mesure-comme-zero : sous levier, le non mesure se rend 0 ; il porte sur contexte et modele", () => {
  const propre = par(cellulesBarre({ observed: null }));
  const sabote = cellulesBarre({ observed: null }, { sabote: true });
  assert.equal(propre.modele.etat, "non-mesure");
  assert.deepEqual([par(sabote).modele.etat, par(sabote).modele.valeur], ["mesure", 0], "le levier remet le defaut : un zero qui se fait passer pour une mesure");
  assert.equal(cles(sabote), "contexte,modele", "le masquage precede le levier : il ne fait pas reapparaitre de cellule");
  // Il ne touche qu'au non mesure : chaque cellule mesuree reste intacte.
  const e = { observed: { ...OBSERVE, context: null } };
  const propreTout = cellulesBarre(e);
  const saboteTout = cellulesBarre(e, { sabote: true });
  assert.ok(propreTout.some((c) => c.etat === "non-mesure"), "le decor porte au moins une cellule non mesuree");
  propreTout.forEach((c, i) => {
    if (c.etat === "non-mesure") assert.deepEqual([saboteTout[i].etat, saboteTout[i].valeur], ["mesure", 0], c.cle);
    else assert.deepEqual(saboteTout[i], c, `${c.cle} : intacte sous le levier`);
  });
});

test("B5 FALSIFICATION barre-masque-le-rempli : sous levier, plan, sous-agents et canal disparaissent MEME remplis", () => {
  const propre = cellulesBarre({ observed: OBSERVE, canal: CANAL });
  const sabote = cellulesBarre({ observed: OBSERVE, canal: CANAL }, { masqueRempli: true });
  assert.equal(cles(propre), "contexte,modele,plan,sous-agents,canal", "precondition : le decor remplit les trois cellules");
  assert.equal(cles(sabote), "contexte,modele", "le levier remet le defaut : une donnee presente tue");
  assert.deepEqual(sabote, propre.slice(0, 2), "contexte et modele intacts sous le levier");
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
