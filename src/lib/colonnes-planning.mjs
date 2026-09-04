// LA DERIVATION DES 4 COLONNES DU PLANNING, projection vivante du backlog.
//
// Le tableau ne tient PAS sa propre copie : il DERIVE, par agent, 4 colonnes de
// deux natures (chantier "planning = projection vivante", 26/08) :
//   - En cours + Bloquee = etat COURANT (max 1 carte/agent chacune) ;
//   - Backlog + Livree    = LISTES (N cartes/agent).
//
// SOURCES, une par nature :
//   Backlog  : planning.projection[agent].cartes {ref, titre} - l'INSTANTANE que
//              l'agent pousse (Lot A). Inclut, pour Jarvis, ses chantiers non
//              encore dispatches (ils vivent dans SON snapshot).
//   En cours : le PLAN VIVANT prime (observed[agent].plan != null = 1er TodoWrite) ;
//              sinon l'ordre "acked" le plus recent. Max 1.
//   Bloquee  : un arbitrage en attente -> attend MATTEO (prime) ; sinon un ordre
//              "blocked" -> attend JARVIS. Max 1. La carte DIT qui elle attend.
//   Livree   : ordres "done" ET NON CLOS (archivage MANUEL 04/09), avec le badge
//              "sur main" dev-only. Les done CLOS -> livreeArchivees (toggle).
//
// CARTES PAR AGENT : une carte est liee a UN agent. Le relais (Claudette livre ->
// Jarvis valide) cree une 2e carte portee par le SNAPSHOT DU RECEVEUR - ce module
// ne fabrique rien, il rend ce que chaque agent a pousse et ce que le bus porte.
//
// PUR ET FALSIFIABLE hors navigateur. Les leviers regle 9 sont INJECTES (le
// composant passe uiSabotaged(...), localStorage-only donc inerte en node ; le
// vecteur node injecte le booleen). Meme patron que capterTrafic (trafic-fil.mjs).

import { enAttente } from "./arbitrage.mjs";

/**
 * @param entrees { agents, planning, ordres, observed, arbitrages }
 *   agents      string[]  ordre d'affichage des lignes (state.order)
 *   planning    [{ agent, cartes:[{ref,titre}], pushed_at }]  (planning.projection)
 *   ordres      OrderView[] enrichis (sur_main dev-only ; archivage = clos)
 *   observed    Record<slug, { plan: {...}|null, ... }>
 *   arbitrages  Arbitrage[]|null
 * @param leviers { livreeIgnoreDone, badgeToujours, carteSansAgentPasse, enCoursIgnoreClos } (regle 9)
 * @returns { lignes: string[], parAgent: Map<slug, {backlog, enCours, bloquee, livree}> }
 */
export function deriverColonnes(
  { agents = [], planning = [], ordres = [], observed = {}, arbitrages = null } = {},
  { livreeIgnoreDone = false, badgeToujours = false, carteSansAgentPasse = false, enCoursIgnoreClos = false } = {}
) {
  // G "0 carte orpheline" : une carte est reliee a UN agent. Un agent vide/absent
  // est ECARTE (la couche non-attribuee de 2.3 est retiree, B3). Le levier laisse
  // passer l'orpheline -> elle reapparait, le vecteur doit rougir.
  const valideAgent = (a) =>
    carteSansAgentPasse ? true : typeof a === "string" && a.trim().length > 0;

  const backlogParAgent = new Map();
  for (const l of planning) {
    if (!valideAgent(l?.agent)) continue;
    backlogParAgent.set(l.agent, Array.isArray(l.cartes) ? l.cartes : []);
  }
  const ordresParAgent = new Map();
  for (const o of ordres) {
    if (!valideAgent(o?.to)) continue;
    if (!ordresParAgent.has(o.to)) ordresParAgent.set(o.to, []);
    ordresParAgent.get(o.to).push(o);
  }
  const arbParAgent = new Map();
  for (const a of enAttente(arbitrages)) {
    if (!valideAgent(a?.agent)) continue;
    if (!arbParAgent.has(a.agent)) arbParAgent.set(a.agent, []);
    arbParAgent.get(a.agent).push(a);
  }

  // LIGNES : l'ordre d'affichage d'abord (state.order), puis tout agent connu
  // d'une source qui n'y figure pas encore - un agent qui pousse ou recoit un
  // ordre sans etre dans state.order apparait quand meme (il travaille).
  const vus = new Set();
  const lignes = [];
  const ajouter = (a) => {
    if (valideAgent(a) && !vus.has(a)) {
      vus.add(a);
      lignes.push(a);
    }
  };
  for (const a of agents) ajouter(a);
  for (const src of [backlogParAgent, ordresParAgent, arbParAgent])
    for (const a of src.keys()) ajouter(a);
  for (const a of Object.keys(observed)) ajouter(a);

  const parAgent = new Map();
  for (const agent of lignes) {
    const mesOrdres = ordresParAgent.get(agent) ?? [];

    const backlog = backlogParAgent.get(agent) ?? [];

    // En cours : plan vivant prime, sinon acked le plus recent NON CLOS (max 1).
    // !o.clos (04/09, chantier en-cours-orphelins) : clore une carte en-cours la
    // retire d'En cours comme d'une Livree - vire les orphelins (order-ack sans
    // order-done jamais). Reversible via le toggle archivees -> fiche -> Rouvrir.
    // Le levier enCoursIgnoreClos (regle 9) reintroduit l'ancien comportement
    // (ignore clos) -> une carte close resterait en En cours, le vecteur rougit.
    let enCours = null;
    if (observed[agent]?.plan != null) {
      enCours = { source: "plan", ordre: null };
    } else {
      const acked = mesOrdres
        .filter((o) => o.status === "acked" && (enCoursIgnoreClos || !o.clos))
        .sort((a, b) => String(b.acked_at ?? "").localeCompare(String(a.acked_at ?? "")));
      if (acked[0]) enCours = { source: "ordre", ordre: acked[0] };
    }

    // Bloquee : arbitrage (Matteo) prime, sinon ordre blocked NON CLOS (Jarvis). Max 1.
    // !o.clos (04/09) : meme invariant qu'En cours/Livree - clore retire la carte
    // de N'IMPORTE quelle colonne live (un blocked clos ne reste pas coince). Meme
    // levier enCoursIgnoreClos que ci-dessus (il couvre En cours ET Bloquee).
    let bloquee = null;
    const arbs = arbParAgent.get(agent) ?? [];
    if (arbs.length) {
      bloquee = { attend: "matteo", nbArbitrages: arbs.length, ordre: null };
    } else {
      const bloque = mesOrdres.find((o) => o.status === "blocked" && (enCoursIgnoreClos || !o.clos));
      if (bloque) bloquee = { attend: "jarvis", nbArbitrages: 0, ordre: bloque };
    }

    // Livree : done ET NON CLOS (archivage MANUEL 04/09 : "clore" = "archiver",
    // reversible via rouvrir). Le levier livreeIgnoreDone ignore le filtre -> une
    // carte non-livree ou close passe en Livree, le vecteur doit rougir.
    // badge_sur_main DEV-ONLY : undefined (donc masque) quand sur_main est null
    // (projet non-dev sans depot) ; le levier badgeToujours force le badge -> il
    // apparaitrait meme sur un non-dev, le vecteur doit rougir.
    const badge = (o) =>
      badgeToujours ? true : o.sur_main === null ? undefined : o.sur_main;
    const done = mesOrdres.filter((o) => o.status === "done");
    const livree = (livreeIgnoreDone ? mesOrdres : done.filter((o) => !o.clos)).map((o) => ({
      ordre: o,
      badge_sur_main: badge(o),
    }));
    // Les ARCHIVEES = TOUTES les cartes CLOSES (done, en-cours OU bloquee), pas
    // juste les done (elargissement 04/09, chantier en-cours-orphelins). C'est
    // l'UNIQUE bac des cartes closes, hors des colonnes live, revele par le toggle
    // "afficher les archivees" -> fiche -> Rouvrir -> la carte revient dans SA
    // colonne d'origine (qui honore clos). C'est le seul moyen de rouvrir une
    // en-cours/bloquee close : une fois close elle n'a plus de carte cliquable.
    const livreeArchivees = mesOrdres
      .filter((o) => o.clos)
      .map((o) => ({ ordre: o, badge_sur_main: badge(o) }));

    parAgent.set(agent, { backlog, enCours, bloquee, livree, livreeArchivees });
  }

  return { lignes, parAgent };
}

/**
 * AGREGATION PAR COLONNE (layout kanban). Aplatit la derivation par-agent en 4
 * LISTES, une par etat, sur TOUS les agents. Chaque carte GARDE son agent (le
 * kanban n'a plus d'en-tete de ligne : l'agent devient un badge SUR la carte).
 *
 * Fidele a la derivation : En cours/Bloquee restent <= 1 carte par agent (au plus
 * un objet non nul par agent), Backlog/Livree restent des listes. L'ordre suit
 * `lignes` (donc state.order), stable. Le garde orphelin est HERITE : un agent
 * ecarte par deriverColonnes n'est pas dans `lignes`, donc pas dans l'agregation.
 *
 * Pur : ne lit que la sortie de deriverColonnes, ne rejoue aucune regle.
 *
 * @param derive sortie de deriverColonnes ({ lignes, parAgent })
 * @returns { backlog, encours, bloquee, livree } - listes de cartes { agent, ... }
 */
export function agregerParColonne({ lignes = [], parAgent = new Map() } = {}) {
  const backlog = [];
  const encours = [];
  const bloquee = [];
  const livree = [];
  const livreeArchivees = [];
  for (const agent of lignes) {
    const col = parAgent.get(agent);
    if (!col) continue;
    for (const c of col.backlog ?? []) backlog.push({ agent, ref: c.ref, titre: c.titre });
    if (col.enCours) encours.push({ agent, source: col.enCours.source, ordre: col.enCours.ordre });
    if (col.bloquee)
      bloquee.push({
        agent,
        attend: col.bloquee.attend,
        nbArbitrages: col.bloquee.nbArbitrages,
        ordre: col.bloquee.ordre,
      });
    for (const x of col.livree ?? [])
      livree.push({ agent, ordre: x.ordre, badge_sur_main: x.badge_sur_main });
    for (const x of col.livreeArchivees ?? [])
      livreeArchivees.push({ agent, ordre: x.ordre, badge_sur_main: x.badge_sur_main });
  }
  return { backlog, encours, bloquee, livree, livreeArchivees };
}
