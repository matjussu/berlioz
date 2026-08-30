// Automatisations (mission libre -> agents) - store et cycle.
//
// Une automatisation = une MISSION LIBRE en francais executee PAR un ou
// plusieurs agents a echeance programmee. C'est un DISPATCH D'ORDRE SUR
// PLANNING (approche A, decision Matteo 30/08), pas un rendu brief/digest.
//
// Store UNIFIE : meme rituals.json que les brief/digest (engine.mjs),
// discrimine par `kind: "mission"`. Une seule source de verite du disque.
// Chaque operation d'ecriture est ETROITE au kind mission : elle ne touche
// jamais un rituel brief/digest voisin (tradeoff assume du store unique).
//
// GARANTIE INACTIF-PAR-DEFAUT : l'automatisme se DEMANDE (a.actif === true).
// Cree sans demande explicite -> INACTIVE. Meme regle que R7 cote rituels,
// et jamais dupliquee cote ecran (le defaut appartient au moteur, seule
// source de verite - cf RitualsPanel.tsx:130-135). Levier de falsification :
// automation-actif-par-omission.

import { readRituals, writeRituals } from "./engine.mjs";
import { validerSchedule, estDue, occurrencesManquees, prochaineOccurrence } from "../schedule.mjs";
import { sabotaged } from "../sabotage.mjs";

const KIND = "mission";

function estMission(x) {
  return x.kind === KIND;
}

/** Une occurrence est EN VOL tant que tous ses order-done ne sont pas revenus. */
function aEnVol(x) {
  return Array.isArray(x.en_vol) && x.en_vol.length > 0;
}

export function createAutomation(workspaceDir, a) {
  // le schedule est valide AVANT tout : une auto sous le plancher (15 min) ou
  // de type inconnu ne peut meme pas etre creee (schedule.mjs, refus motive).
  validerSchedule(a.schedule);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(a.slug ?? ""))
    throw new Error(`slug invalide: ${a.slug}`);
  const data = readRituals(workspaceDir);
  if (data.rituals.some((x) => x.slug === a.slug))
    throw new Error(`slug deja existant: ${a.slug}`);
  data.rituals.push({
    slug: a.slug,
    kind: KIND,
    mission: a.mission,
    agents: Array.isArray(a.agents) ? a.agents : [],
    schedule: a.schedule,
    // reformulation humaine de l'horaire (celle que l'utilisateur a confirmee).
    // Facultative ; l'UI retombe sinon sur un rendu du schedule structure.
    horaire_humain: a.horaire_humain ?? null,
    destination: a.destination ?? null,
    // l'automatisme se DEMANDE : actif uniquement sur demande explicite
    // (a.actif === true). Sous sabotage, il s'obtient par omission.
    actif: sabotaged("automation-actif-par-omission")
      ? a.actif !== false
      : a.actif === true,
    // marqueur : n'avance qu'au SUCCES (= order-done, cf runAutomation).
    last_success_at: null,
    // occurrences en vol : {occ_iso, order_ids[], agents[]} tant qu'on attend
    // les order-done. Vide au repos.
    en_vol: [],
  });
  writeRituals(workspaceDir, data);
  return data.rituals[data.rituals.length - 1];
}

/**
 * Liste les automatisations, chacune ENRICHIE d'une `prochaine` execution
 * derivee (source unique = prochaineOccurrence de schedule.mjs). Derivee a la
 * lecture, jamais persistee : le store ne porte que le marqueur last_success_at,
 * la prochaine se recalcule a chaque affichage. Pour l'UI GERER (dernière =
 * last_success_at, prochaine = ce champ).
 */
export function listAutomations(workspaceDir, maintenant = Date.now()) {
  return readRituals(workspaceDir)
    .rituals.filter(estMission)
    .map((x) => ({ ...x, prochaine: prochaineOccurrence(x.schedule, x.last_success_at, maintenant) }));
}

export function getAutomation(workspaceDir, slug) {
  const a = readRituals(workspaceDir).rituals.find((x) => x.slug === slug && estMission(x));
  if (!a) throw new Error(`automatisation inconnue: ${slug}`);
  return a;
}

/**
 * Automatisations dues MAINTENANT : mission, ACTIVE, et dont le schedule a une
 * echeance passee depuis le dernier succes. Une auto inactive n'est JAMAIS due
 * (l'automatisme se demande).
 */
export function dueAutomations(workspaceDir, maintenant = Date.now()) {
  return readRituals(workspaceDir)
    .rituals.filter((x) => estMission(x) && x.actif)
    // PAS DE RAFALE : une occurrence deja EN VOL (order-done pas encore recu)
    // bloque le redeclenchement. Sinon chaque tick empilerait un ordre de plus
    // sur un agent lent a repondre. Levier : automation-redispatch-en-vol.
    .filter((x) => (sabotaged("automation-redispatch-en-vol") ? true : !aEnVol(x)))
    .filter((x) => estDue(x.schedule, x.last_success_at, maintenant))
    .map((x) => x.slug);
}

/** Allume / eteint une automatisation. Ecriture etroite au kind mission. */
export function toggleAutomation(workspaceDir, slug, actif) {
  const data = readRituals(workspaceDir);
  const a = data.rituals.find((x) => x.slug === slug && estMission(x));
  if (!a) throw new Error(`automatisation inconnue: ${slug}`);
  a.actif = actif === true;
  writeRituals(workspaceDir, data);
  return a;
}

/** Modifie mission / agents / schedule / destination. Le schedule est revalide. */
export function updateAutomation(workspaceDir, slug, patch) {
  const data = readRituals(workspaceDir);
  const a = data.rituals.find((x) => x.slug === slug && estMission(x));
  if (!a) throw new Error(`automatisation inconnue: ${slug}`);
  if (patch.schedule !== undefined) {
    validerSchedule(patch.schedule);
    a.schedule = patch.schedule;
  }
  if (patch.mission !== undefined) a.mission = patch.mission;
  if (patch.agents !== undefined) a.agents = Array.isArray(patch.agents) ? patch.agents : [];
  if (patch.horaire_humain !== undefined) a.horaire_humain = patch.horaire_humain;
  if (patch.destination !== undefined) a.destination = patch.destination ?? null;
  writeRituals(workspaceDir, data);
  return a;
}

/**
 * Declenche une automatisation : dispatch de la mission aux agents. Le
 * `dispatch` est INJECTE (comme `diffuse` pour les rituels) : ici il fabrique
 * et publie les ordres et rend {ok, order_ids}. Le canal reel (dispatch d'order
 * sur le bus, approche A) et le REVEIL d'un agent arrete vivent cote supervisor.
 *
 * MARQUEUR = ORDER-DONE (decision Matteo 30/08). runAutomation N'AVANCE PAS le
 * marqueur : il enregistre l'occurrence EN VOL avec les order_ids attendus. Le
 * marqueur n'avancera qu'a la reception de TOUS les order-done (onOrderDone).
 * Un dispatch dont l'order-done n'arrive jamais laisse donc le marqueur en
 * place -> la periode est rejouee (no-loss). Levier : automation-marqueur-au-dispatch.
 */
export async function runAutomation(
  workspaceDir,
  slug,
  { dispatch, maintenant = Date.now(), manuel = false }
) {
  const data = readRituals(workspaceDir);
  const a = data.rituals.find((x) => x.slug === slug && estMission(x));
  if (!a) throw new Error(`automatisation inconnue: ${slug}`);
  if (!a.actif && !manuel) return { skipped: "inactive" };
  const enVol = aEnVol(a);
  if (!manuel && enVol && !sabotaged("automation-redispatch-en-vol"))
    return { skipped: "occurrence en vol" };
  if (!manuel && !estDue(a.schedule, a.last_success_at, maintenant))
    return { skipped: "pas due" };

  const manquees = occurrencesManquees(a.schedule, a.last_success_at, maintenant);
  const enRetard = manquees.length > 0 ? { occurrences_manquees: manquees.length } : null;
  const occ = new Date(maintenant).toISOString();

  // dispatch UNE fois (pas de rafale). L'instruction est LIBRE : la mission
  // couvre implicitement la periode depuis le dernier succes.
  const res = await dispatch({ automation: a, agents: a.agents, occ });

  const avanceAuDispatch = sabotaged("automation-marqueur-au-dispatch");
  if (res?.ok && Array.isArray(res.order_ids) && res.order_ids.length) {
    a.en_vol = (a.en_vol ?? []).concat({
      occ,
      dispatched_at: occ,
      order_ids: res.order_ids,
      done: [],
    });
    if (avanceAuDispatch) a.last_success_at = occ; // SABOTAGE : marqueur au dispatch
    writeRituals(workspaceDir, data);
  }

  return {
    slug,
    dispatched: Boolean(res?.ok),
    order_ids: res?.order_ids ?? [],
    en_retard: enRetard,
    marqueur_avance: avanceAuDispatch,
  };
}

/**
 * REVEIL + DISPATCH (Opt2), PUR et injectable. La cible ARRETEE est rallumee
 * par le meme point d'entree in-process que le bouton "demarrer" (`demarrer`,
 * = startAgent cote supervisor), PUIS l'ordre est dispatche (`dispatchOrder`,
 * = order.dispatch depuis le poste). Aucune forge de `from`, aucune source bus,
 * donc aucun affaiblissement de la garde D2 : le reveil est le geste de
 * l'utilisateur qui a cree ET active l'automatisation, differe a l'echeance.
 *
 * `estArrete(agent) -> bool`, `demarrer(agent)`, `dispatchOrder(agent, mission,
 * project) -> order_id | null`. Rend {ok, order_ids}. Un demarrage qui echoue
 * (memoire pleine) n'emporte pas le dispatch : l'ordre reste en inbox et sera
 * consomme au reveil ulterieur (rattrapage, aucune perte).
 *
 * Levier de falsification : automation-skip-startagent (saute le demarrage ->
 * l'agent arrete reste eteint, le vecteur reveil rougit).
 */
export async function dispatchMission({ agents, mission, project }, { estArrete, demarrer, dispatchOrder }) {
  const sauterDemarrage = sabotaged("automation-skip-startagent");
  const order_ids = [];
  for (const agent of agents ?? []) {
    if (estArrete(agent) && !sauterDemarrage) {
      try {
        demarrer(agent);
      } catch {
        // memoire pleine : l'ordre reste en inbox, consomme au reveil (rattrapage)
      }
    }
    const id = dispatchOrder(agent, mission, project);
    if (id) order_ids.push(id);
  }
  return { ok: order_ids.length > 0, order_ids };
}

/**
 * Un order-done vient d'arriver sur le bus. S'il repond a une occurrence en
 * vol, on le coche ; quand TOUS les order-done d'une occurrence sont revenus,
 * le marqueur avance (marqueur = order-done) et l'occurrence quitte le vol.
 * Un order-done etranger a toute occurrence est ignore sans erreur.
 */
export function onOrderDone(workspaceDir, order_id) {
  const data = readRituals(workspaceDir);
  let changed = false;
  let advanced = null;
  let matched = null; // {slug, mission} si cet order-done appartient a une auto
  for (const a of data.rituals.filter(estMission)) {
    const occ = (a.en_vol ?? []).find((o) => o.order_ids.includes(order_id));
    if (!occ) continue;
    matched = { slug: a.slug, mission: a.mission };
    if (!occ.done.includes(order_id)) {
      occ.done.push(order_id);
      changed = true;
    }
    if (occ.done.length === occ.order_ids.length) {
      a.last_success_at = occ.occ; // le marqueur avance : periode couverte
      a.en_vol = a.en_vol.filter((o) => o !== occ);
      advanced = { slug: a.slug, at: occ.occ };
    }
    break;
  }
  if (changed) writeRituals(workspaceDir, data);
  // `matched` dit au supervisor que ce resultat est celui d'une automatisation
  // (et lequel) -> il peut le pousser au chat appaire. Un order-done etranger
  // rend matched:null -> aucun push (scope automations).
  return { matched, advanced };
}

/**
 * Supprime une automatisation. ETROIT : ne retire que l'entree de kind mission
 * portant ce slug - un rituel brief/digest voisin reste intact.
 */
export function deleteAutomation(workspaceDir, slug) {
  const data = readRituals(workspaceDir);
  const avant = data.rituals.length;
  data.rituals = data.rituals.filter((x) => !(x.slug === slug && estMission(x)));
  if (data.rituals.length === avant) throw new Error(`automatisation inconnue: ${slug}`);
  writeRituals(workspaceDir, data);
  return { deleted: slug };
}
