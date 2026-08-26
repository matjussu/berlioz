// LA DERIVATION DES 4 COLONNES DU PLANNING - vecteur du Lot D (2026-08-26).
//
// Le planning est une PROJECTION VIVANTE : 4 colonnes derivees par agent depuis
// (planning.projection = snapshots, order.list = ordres enrichis Lot C, observed
// = plan vivant, arbitrages). Cette derivation est PURE et vit ici pour etre
// testable et FALSIFIABLE hors navigateur - le pixel n'est PAS teste (temoin
// visuel = recette Matteo), seule la LOGIQUE l'est (regle 9).
//
// Les leviers sont INJECTES ({ livreeIgnoreDone, badgeToujours,
// carteSansAgentPasse }) : en prod le composant passe uiSabotaged(...), qui est
// localStorage-only donc inerte en node. Meme patron que trafic-fil.test.mjs.
//
// Usage : node --test src/lib/colonnes-planning.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { deriverColonnes, agregerParColonne } from "./colonnes-planning.mjs";

const T = "2026-08-26T12:00:00.000Z";
const ordre = (o) => ({
  order_id: o.order_id,
  title: o.title ?? o.order_id,
  to: o.to,
  status: o.status,
  acked_at: o.acked_at ?? null,
  blocked: o.blocked ?? null,
  done_at: o.done_at ?? null,
  sur_main: o.sur_main ?? false,
  archivee: o.archivee ?? false,
});

function jeu() {
  return {
    agents: ["claudette", "jarvis", "cm"],
    planning: [
      { agent: "claudette", cartes: [{ ref: "c1", titre: "Chantier 1" }], pushed_at: T },
      { agent: "jarvis", cartes: [{ ref: "j1", titre: "Backlog Jarvis non dispatche" }], pushed_at: T },
    ],
    ordres: [
      ordre({ order_id: "o-acked", to: "claudette", status: "acked", acked_at: T }),
      ordre({ order_id: "o-done", to: "claudette", status: "done", done_at: T, sur_main: true }),
      ordre({ order_id: "o-done-arch", to: "claudette", status: "done", done_at: T, sur_main: true, archivee: true }),
      ordre({ order_id: "o-done-nomain", to: "cm", status: "done", done_at: T, sur_main: false }),
      ordre({ order_id: "o-acked-cm", to: "cm", status: "acked", acked_at: T }),
      ordre({ order_id: "o-blocked-cm", to: "cm", status: "blocked", blocked: { reason: "manque X", at: T } }),
    ],
    observed: { claudette: { plan: { total: 3, faits: 1, en_cours: "Cablage", etape: 2, mesure_a: T, sous_agent_masque: false } } },
    arbitrages: [{ agent: "jarvis", statut: "en-attente", question: "Go prod ?", cree_le: T, bloquant: true }],
  };
}

test("Backlog = snapshot par agent, inclut le backlog Jarvis non dispatche", () => {
  const { parAgent } = deriverColonnes(jeu());
  assert.deepEqual(parAgent.get("claudette").backlog, [{ ref: "c1", titre: "Chantier 1" }]);
  assert.equal(parAgent.get("jarvis").backlog[0].ref, "j1");
});

test("En cours : le plan vivant PRIME (observed.plan present)", () => {
  const { parAgent } = deriverColonnes(jeu());
  assert.equal(parAgent.get("claudette").enCours?.source, "plan");
});

test("En cours : sans plan, l'ordre acked le plus recent", () => {
  const { parAgent } = deriverColonnes(jeu());
  const ec = parAgent.get("cm").enCours;
  assert.equal(ec?.source, "ordre");
  assert.equal(ec?.ordre?.order_id, "o-acked-cm");
});

test("Bloquee : un arbitrage en attente -> attend Matteo (prime sur blocked)", () => {
  const { parAgent } = deriverColonnes(jeu());
  assert.equal(parAgent.get("jarvis").bloquee?.attend, "matteo");
});

test("Bloquee : un ordre blocked (sans arbitrage) -> attend Jarvis", () => {
  const { parAgent } = deriverColonnes(jeu());
  assert.equal(parAgent.get("cm").bloquee?.attend, "jarvis");
});

test("Livree : done ET !archivee seulement ; badge suit sur_main", () => {
  const { parAgent } = deriverColonnes(jeu());
  const liv = parAgent.get("claudette").livree;
  const ids = liv.map((x) => x.ordre.order_id);
  assert.deepEqual(ids, ["o-done"]); // o-acked exclu (pas done), o-done-arch exclu (archivee)
  assert.equal(liv[0].badge_sur_main, true);
  // cm : un done PAS sur main -> present en Livree, badge false
  const livCm = parAgent.get("cm").livree;
  assert.equal(livCm.find((x) => x.ordre.order_id === "o-done-nomain").badge_sur_main, false);
});

test("STRUCTUREL (reflet Lot B) : un agent absent de planning.projection n'a plus de backlog", () => {
  const e = jeu();
  e.planning = e.planning.filter((l) => l.agent !== "claudette"); // claudette /clear -> retiree
  const { parAgent } = deriverColonnes(e);
  assert.deepEqual(parAgent.get("claudette").backlog, []);
});

// ---- FALSIFICATION (regle 9), leviers injectes ----

test("FALSIF livree-ignore-done : sans levier une carte non-done n'est PAS en Livree", () => {
  const clean = deriverColonnes(jeu()).parAgent.get("claudette").livree.map((x) => x.ordre.order_id);
  assert.ok(!clean.includes("o-acked"), "o-acked (acked) ne doit pas etre en Livree");
  const sabote = deriverColonnes(jeu(), { livreeIgnoreDone: true }).parAgent.get("claudette").livree.map((x) => x.ordre.order_id);
  assert.ok(sabote.includes("o-acked"), "sous le levier, la non-done passe en Livree (le test doit rougir)");
});

test("FALSIF badge-sur-main-toujours : sans levier une carte pas sur main n'a PAS le badge", () => {
  const clean = deriverColonnes(jeu()).parAgent.get("cm").livree.find((x) => x.ordre.order_id === "o-done-nomain");
  assert.equal(clean.badge_sur_main, false);
  const sabote = deriverColonnes(jeu(), { badgeToujours: true }).parAgent.get("cm").livree.find((x) => x.ordre.order_id === "o-done-nomain");
  assert.equal(sabote.badge_sur_main, true);
});

test("FALSIF carte-sans-agent-passe : sans levier une carte sans agent est ecartee (0 orpheline)", () => {
  const e = jeu();
  e.planning.push({ agent: "", cartes: [{ ref: "orphelin", titre: "sans agent" }], pushed_at: T });
  e.ordres.push(ordre({ order_id: "o-orphelin", to: "", status: "done", done_at: T }));
  const clean = deriverColonnes(e);
  assert.ok(!clean.lignes.includes(""), "aucune ligne sans agent");
  const sabote = deriverColonnes(e, { carteSansAgentPasse: true });
  assert.ok(sabote.lignes.includes(""), "sous le levier, l'orpheline reapparait (le test doit rougir)");
});

// ---- AGREGATION PAR COLONNE (kanban) : aplatit les cartes de tous les agents
// pour un etat, chaque carte GARDE son agent. deriverColonnes est inchange.

test("agregation : chaque colonne contient les cartes de TOUS les agents pour cet etat", () => {
  const { backlog, encours, bloquee, livree } = agregerParColonne(deriverColonnes(jeu()));
  // Backlog : c1 (claudette) + j1 (jarvis)
  assert.deepEqual(backlog.map((c) => c.ref).sort(), ["c1", "j1"]);
  // En cours : claudette (plan) + cm (acked). jarvis n'a ni plan ni acked -> absent.
  assert.deepEqual(encours.map((c) => c.agent).sort(), ["claudette", "cm"]);
  // Bloquee : jarvis (arbitrage) + cm (blocked)
  assert.deepEqual(bloquee.map((c) => c.agent).sort(), ["cm", "jarvis"]);
  // Livree : o-done (claudette) + o-done-nomain (cm) ; o-done-arch exclu
  assert.deepEqual(livree.map((c) => c.ordre.order_id).sort(), ["o-done", "o-done-nomain"]);
});

test("agregation : chaque carte GARDE son agent (badge kanban) et son badge sur_main", () => {
  const agg = agregerParColonne(deriverColonnes(jeu()));
  const toutes = [...agg.backlog, ...agg.encours, ...agg.bloquee, ...agg.livree];
  assert.ok(toutes.every((c) => typeof c.agent === "string" && c.agent.length > 0), "toute carte porte un agent");
  const claud = agg.livree.find((c) => c.ordre.order_id === "o-done");
  assert.equal(claud.agent, "claudette");
  assert.equal(claud.badge_sur_main, true);
});

test("agregation : En cours et Bloquee sont <= 1 carte par agent", () => {
  const { encours, bloquee } = agregerParColonne(deriverColonnes(jeu()));
  const uniq = (l) => new Set(l.map((c) => c.agent)).size === l.length;
  assert.ok(uniq(encours), "En cours : au plus une carte par agent");
  assert.ok(uniq(bloquee), "Bloquee : au plus une carte par agent");
});

test("agregation : ordre STABLE (suit l'ordre des agents)", () => {
  const e = jeu();
  e.agents = ["jarvis", "claudette", "cm"]; // ordre impose
  const { backlog } = agregerParColonne(deriverColonnes(e));
  // j1 (jarvis) doit venir avant c1 (claudette)
  assert.deepEqual(backlog.map((c) => c.ref), ["j1", "c1"]);
});

test("agregation : herite du garde orphelin (aucune carte sans agent, sauf sous levier)", () => {
  const e = jeu();
  e.planning.push({ agent: "", cartes: [{ ref: "orphelin", titre: "sans agent" }], pushed_at: T });
  const clean = agregerParColonne(deriverColonnes(e));
  assert.ok(clean.backlog.every((c) => c.agent.length > 0), "aucune carte orpheline dans l'agregation");
  const sabote = agregerParColonne(deriverColonnes(e, { carteSansAgentPasse: true }));
  assert.ok(sabote.backlog.some((c) => c.agent === ""), "sous le levier, l'orpheline agregee reapparait");
});
