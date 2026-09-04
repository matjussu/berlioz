// LA DERIVATION DES 4 COLONNES DU PLANNING - vecteur du Lot D (2026-08-26),
// PORTE a l'ARCHIVAGE MANUEL le 04/09.
//
// Le planning est une PROJECTION VIVANTE : 4 colonnes derivees par agent depuis
// (planning.projection = snapshots, order.list = ordres enrichis, observed =
// plan vivant, arbitrages). Cette derivation est PURE et vit ici pour etre
// testable et FALSIFIABLE hors navigateur - le pixel n'est PAS teste (temoin
// visuel = recette Matteo), seule la LOGIQUE l'est (regle 9).
//
// PIVOT 04/09 : Livree = done ET NON CLOS ("clore" = "archiver", reversible via
// rouvrir). Les done CLOS -> livreeArchivees (revelees par le toggle). Badge
// sur-main DEV-ONLY : sur_main null (projet non-dev sans depot) -> AUCUN badge.
//
// EXTENSION 04/09 (chantier en-cours-orphelins) : En cours et Bloquee HONORENT
// clos comme Livree. Clore une carte En cours (un orphelin : order-ack sans
// order-done jamais) ou Bloquee la retire de sa colonne live et l'envoie dans
// livreeArchivees, l'UNIQUE bac des closes (done + en-cours + bloquee). C'est le
// seul moyen de rouvrir une en-cours/bloquee close, qui n'a plus de carte
// cliquable une fois hors de sa colonne.
//
// Les leviers sont INJECTES ({ livreeIgnoreDone, badgeToujours,
// carteSansAgentPasse, enCoursIgnoreClos }) : en prod le composant passe
// uiSabotaged(...), qui est localStorage-only donc inerte en node. Meme patron
// que trafic-fil.test.mjs.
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
  // sur_main preserve null explicite (non-dev), defaut false (dev sans head_sha).
  sur_main: "sur_main" in o ? o.sur_main : false,
  clos: o.clos ?? null,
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
      // done CLOS (= archive) : hors Livree live, dans livreeArchivees.
      ordre({ order_id: "o-done-clos", to: "claudette", status: "done", done_at: T, sur_main: true, clos: { at: T } }),
      // dev PAS sur main : en Livree, badge false (informatif).
      ordre({ order_id: "o-done-nomain", to: "cm", status: "done", done_at: T, sur_main: false }),
      // NON-DEV (projet sans depot) : sur_main null -> aucun badge (undefined).
      ordre({ order_id: "o-done-nondev", to: "cm", status: "done", done_at: T, sur_main: null }),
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

test("Livree : done ET NON CLOS ; le done CLOS part en archivees ; badge dev-only", () => {
  const { parAgent } = deriverColonnes(jeu());
  const claud = parAgent.get("claudette");
  const ids = claud.livree.map((x) => x.ordre.order_id);
  assert.deepEqual(ids, ["o-done"]); // o-acked exclu (pas done), o-done-clos exclu (clos)
  assert.equal(claud.livree[0].badge_sur_main, true);
  // o-done-clos : hors de la colonne live, present dans livreeArchivees
  assert.deepEqual(claud.livreeArchivees.map((x) => x.ordre.order_id), ["o-done-clos"]);
  const livCm = parAgent.get("cm").livree;
  // dev PAS sur main -> present en Livree, badge false (informatif)
  assert.equal(livCm.find((x) => x.ordre.order_id === "o-done-nomain").badge_sur_main, false);
  // NON-DEV (sur_main null) -> present en Livree mais AUCUN badge (undefined)
  assert.equal(livCm.find((x) => x.ordre.order_id === "o-done-nondev").badge_sur_main, undefined);
});

test("TEMOIN archivage manuel : clore sort de Livree (-> archivees), rouvrir revient", () => {
  const e = jeu();
  let claud = deriverColonnes(e).parAgent.get("claudette");
  assert.ok(claud.livree.some((x) => x.ordre.order_id === "o-done"), "depart : o-done en Livree");
  assert.ok(!claud.livreeArchivees.some((x) => x.ordre.order_id === "o-done"), "depart : pas en archivees");
  // CLORE (= archiver) : on pose clos sur o-done.
  e.ordres.find((o) => o.order_id === "o-done").clos = { at: T };
  claud = deriverColonnes(e).parAgent.get("claudette");
  assert.ok(!claud.livree.some((x) => x.ordre.order_id === "o-done"), "clos -> sort de Livree");
  assert.ok(claud.livreeArchivees.some((x) => x.ordre.order_id === "o-done"), "clos -> dans archivees");
  // ROUVRIR : on retire clos -> revient en Livree, sort des archivees.
  e.ordres.find((o) => o.order_id === "o-done").clos = null;
  claud = deriverColonnes(e).parAgent.get("claudette");
  assert.ok(claud.livree.some((x) => x.ordre.order_id === "o-done"), "rouvrir -> revient en Livree");
  assert.ok(!claud.livreeArchivees.some((x) => x.ordre.order_id === "o-done"), "rouvrir -> plus en archivees");
});

test("TEMOIN orphelins : clore une carte EN COURS / BLOQUEE la retire de sa colonne + entre en archivees ; rouvrir revient", () => {
  const e = jeu();
  // cm : o-acked-cm en En cours (pas de plan), o-blocked-cm en Bloquee.
  let cm = deriverColonnes(e).parAgent.get("cm");
  assert.equal(cm.enCours?.ordre?.order_id, "o-acked-cm", "depart : o-acked-cm en En cours");
  assert.equal(cm.bloquee?.ordre?.order_id, "o-blocked-cm", "depart : o-blocked-cm en Bloquee");
  assert.ok(
    !cm.livreeArchivees.some((x) => ["o-acked-cm", "o-blocked-cm"].includes(x.ordre.order_id)),
    "depart : ni l'un ni l'autre en archivees",
  );
  // CLORE les deux (l'orphelin en-cours + le blocked).
  e.ordres.find((o) => o.order_id === "o-acked-cm").clos = { at: T };
  e.ordres.find((o) => o.order_id === "o-blocked-cm").clos = { at: T };
  cm = deriverColonnes(e).parAgent.get("cm");
  assert.equal(cm.enCours, null, "acked clos -> QUITTE En cours (plus d'orphelin coince)");
  assert.equal(cm.bloquee, null, "blocked clos -> QUITTE Bloquee");
  const arch = cm.livreeArchivees.map((x) => x.ordre.order_id).sort();
  assert.deepEqual(arch, ["o-acked-cm", "o-blocked-cm"], "les deux closes sont dans le bac archivees (done + en-cours + bloquee)");
  // ROUVRIR l'en-cours -> revient en En cours, sort des archivees.
  e.ordres.find((o) => o.order_id === "o-acked-cm").clos = null;
  cm = deriverColonnes(e).parAgent.get("cm");
  assert.equal(cm.enCours?.ordre?.order_id, "o-acked-cm", "rouvrir -> revient en En cours");
  assert.ok(!cm.livreeArchivees.some((x) => x.ordre.order_id === "o-acked-cm"), "rouvrir -> plus en archivees");
});

test("STRUCTUREL (reflet Lot B) : un agent absent de planning.projection n'a plus de backlog", () => {
  const e = jeu();
  e.planning = e.planning.filter((l) => l.agent !== "claudette"); // claudette /clear -> retiree
  const { parAgent } = deriverColonnes(e);
  assert.deepEqual(parAgent.get("claudette").backlog, []);
});

// ---- FALSIFICATION (regle 9), leviers injectes ----

test("FALSIF livree-ignore-done : sans levier une carte non-done (ou close) n'est PAS en Livree", () => {
  const clean = deriverColonnes(jeu()).parAgent.get("claudette").livree.map((x) => x.ordre.order_id);
  assert.ok(!clean.includes("o-acked"), "o-acked (acked) ne doit pas etre en Livree");
  assert.ok(!clean.includes("o-done-clos"), "o-done-clos (clos) ne doit pas etre en Livree live");
  const sabote = deriverColonnes(jeu(), { livreeIgnoreDone: true }).parAgent.get("claudette").livree.map((x) => x.ordre.order_id);
  assert.ok(sabote.includes("o-acked"), "sous le levier, la non-done passe en Livree (le test doit rougir)");
  assert.ok(sabote.includes("o-done-clos"), "sous le levier, la close passe en Livree (le test doit rougir)");
});

test("FALSIF badge-sur-main-toujours : sans levier badge DEV-ONLY (non-dev = aucun badge)", () => {
  const clean = deriverColonnes(jeu()).parAgent.get("cm").livree;
  assert.equal(clean.find((x) => x.ordre.order_id === "o-done-nomain").badge_sur_main, false);
  assert.equal(clean.find((x) => x.ordre.order_id === "o-done-nondev").badge_sur_main, undefined, "non-dev : aucun badge");
  const sabote = deriverColonnes(jeu(), { badgeToujours: true }).parAgent.get("cm").livree;
  assert.equal(sabote.find((x) => x.ordre.order_id === "o-done-nomain").badge_sur_main, true);
  // le levier badge le NON-DEV a tort -> le vecteur doit rougir
  assert.equal(sabote.find((x) => x.ordre.order_id === "o-done-nondev").badge_sur_main, true, "sous le levier, le non-dev est badge a tort");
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

test("FALSIF en-cours-ignore-clos : sans levier une carte close QUITTE En cours/Bloquee ; sous levier elle y reste (rougit)", () => {
  const e = jeu();
  e.ordres.find((o) => o.order_id === "o-acked-cm").clos = { at: T };
  e.ordres.find((o) => o.order_id === "o-blocked-cm").clos = { at: T };
  const clean = deriverColonnes(e).parAgent.get("cm");
  assert.equal(clean.enCours, null, "sans levier : l'acked clos ne reste PAS en En cours");
  assert.equal(clean.bloquee, null, "sans levier : le blocked clos ne reste PAS en Bloquee");
  const sabote = deriverColonnes(e, { enCoursIgnoreClos: true }).parAgent.get("cm");
  assert.equal(sabote.enCours?.ordre?.order_id, "o-acked-cm", "sous le levier, la close reste en En cours (le test doit rougir)");
  assert.equal(sabote.bloquee?.ordre?.order_id, "o-blocked-cm", "sous le levier, la close reste en Bloquee (le test doit rougir)");
});

// ---- AGREGATION PAR COLONNE (kanban) : aplatit les cartes de tous les agents
// pour un etat, chaque carte GARDE son agent. deriverColonnes est inchange.

test("agregation : chaque colonne contient les cartes de TOUS les agents pour cet etat", () => {
  const { backlog, encours, bloquee, livree, livreeArchivees } = agregerParColonne(deriverColonnes(jeu()));
  // Backlog : c1 (claudette) + j1 (jarvis)
  assert.deepEqual(backlog.map((c) => c.ref).sort(), ["c1", "j1"]);
  // En cours : claudette (plan) + cm (acked). jarvis n'a ni plan ni acked -> absent.
  assert.deepEqual(encours.map((c) => c.agent).sort(), ["claudette", "cm"]);
  // Bloquee : jarvis (arbitrage) + cm (blocked)
  assert.deepEqual(bloquee.map((c) => c.agent).sort(), ["cm", "jarvis"]);
  // Livree : o-done (claudette) + o-done-nomain + o-done-nondev (cm) ; o-done-clos exclu (archive)
  assert.deepEqual(livree.map((c) => c.ordre.order_id).sort(), ["o-done", "o-done-nomain", "o-done-nondev"]);
  // Archivees : le done CLOS
  assert.deepEqual(livreeArchivees.map((c) => c.ordre.order_id), ["o-done-clos"]);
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
