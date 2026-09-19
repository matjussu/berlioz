// AUTORISATION DE COMMANDE INTER-AGENTS - relation ORIENTEE coordinateur ->
// subordonne. C'est la source de "qui peut COMMANDER qui" (envoyer une commande
// CC native a un pair : /clear, /model, /context, skills curees).
//
// POURQUOI UN MODULE A PART, ET PAS LE GRAPHE. Le graphe (graphe.mjs) est
// NON-ORIENTE par conception (aretes bidirectionnelles, reveil mutuel) : il
// borne QUI PEUT PARLER a qui. Une commande, elle, a un SENS : le coordinateur
// commande son subordonne, jamais l'inverse. Mesure Phase 0 (2026-09-19,
// ordre 2026-09-19-1927) : le graphe ne peut PAS exprimer cette direction
// (autoriseEnvoiPeer / aUneArete sont symetriques ; "role" d'un agent = son
// champ `description` en texte libre, supervisor.mjs). On ajoute donc une
// relation orientee SEPAREE, sans polluer l'invariant "une seule verite,
// non-orientee" du graphe.
//
// UNE SEULE VERITE, DERIVEE. La direction est portee par UN champ : `coordinateur`
// sur la fiche de l'ENFANT (son parent). L'ensemble "mes subordonnes" n'est
// JAMAIS stocke a cote : il se DERIVE (subordonnesDe, scan des fiches). Meme
// raison que le graphe refuse une liste de pairs par agent : deux listes qui se
// recopient derivent, et une seule serait testee.
//
// DEFAUT-DENY. Pas de coordinateur declare = personne ne commande cet agent.
// Un coordinateur absent ou vide n'autorise personne. La direction est stricte
// et A UN SEUL NIVEAU : transitivite (un coordinateur commande les subordonnes
// de ses subordonnes) HORS SCOPE v1 (decision Matteo 2026-09-19).

import { aUneArete } from "./graphe.mjs";
import { sabotaged } from "./sabotage.mjs";

/**
 * `from` a-t-il le droit de COMMANDER `to` ? Verdict {ok, raison}.
 *
 * PUR et testable a sec : l'appelant resout le coordinateur de `to` (depuis sa
 * fiche agent.json) et passe le graphe. Le predicat ne lit aucun disque.
 *
 * DEUX conditions cumulatives :
 *   1. DIRECTION : `from` est le coordinateur DIRECT de `to`
 *      (coordinateurDeTo === from). C'est le coeur. Le sens inverse
 *      (subordonne -> coordinateur) est STRUCTURELLEMENT faux : le coordinateur
 *      de `to` n'est pas le subordonne de `to`. Deux pairs non relies par cette
 *      relation : refus.
 *   2. DEFENSE EN PROFONDEUR : commander c'est ENVOYER, donc l'arete de
 *      communication (C1, graphe) doit AUSSI exister. Ce controle reflete la
 *      garde d'envoi ; il ne s'y substitue pas (l'enforcement reel reste au
 *      point d'envoi cote supervisor).
 *
 * @param {object} p
 * @param {string} p.from slug de l'emetteur (impose par le canal IPC au point d'envoi)
 * @param {string} p.to slug du destinataire
 * @param {string|null|undefined} p.coordinateurDeTo champ `coordinateur` de la fiche de `to`
 * @param {{aretes: Array}} p.graphe graphe de communication
 * @returns {{ok: boolean, raison: string}}
 */
export function peutCommander({ from, to, coordinateurDeTo, graphe }) {
  if (!from || !to || typeof from !== "string" || typeof to !== "string") {
    return { ok: false, raison: "commande refusee : from et to doivent etre des slugs d'agents" };
  }
  if (from === to) {
    return { ok: false, raison: "commande refusee : un agent ne se commande pas lui-meme" };
  }

  // DIRECTION. Le champ coordinateur de `to` doit pointer EXACTEMENT vers `from`.
  const estCoordinateurDirect = coordinateurDeTo != null && coordinateurDeTo === from;

  // LEVIER (regle 9) "commande-hierarchie-ouverte" : on ignore la direction. La
  // propriete protegee tombe -> un non-coordinateur (b) ET le sens inverse (c)
  // passent au lieu de rougir. L'arete C1 ci-dessous reste appliquee : le levier
  // casse la SEULE direction, pas la frontiere de communication.
  if (!sabotaged("commande-hierarchie-ouverte") && !estCoordinateurDirect) {
    return {
      ok: false,
      raison:
        `commande refusee : "${from}" n'est pas le coordinateur direct de "${to}" ` +
        `(coordinateur declare : ${coordinateurDeTo ?? "aucun"}). Seul le coordinateur ` +
        `direct commande son subordonne ; jamais l'inverse, jamais entre agents non relies ` +
        `par cette relation.`,
    };
  }

  // DEFENSE EN PROFONDEUR : l'arete de communication doit exister aussi.
  if (!aUneArete(graphe, from, to)) {
    return {
      ok: false,
      raison:
        `commande refusee : pas d'arete de communication entre "${from}" et "${to}" ` +
        `dans le graphe. Un humain doit declarer ce lien dans les reglages.`,
    };
  }

  return { ok: true, raison: "coordinateur direct + arete de communication presente" };
}

/**
 * Valide une cible de coordinateur proposee pour `agent`. PUR : `existe` est un
 * predicat (slug)=>bool injecte (le verbe le branche sur le disque). Rend
 * {ok:true, val} (val = slug ou null pour "retirer le lien") ou {ok:false, raison}.
 *
 * Un coordinateur null/"" RETIRE le lien : un agent racine (sommet de l'arbre)
 * n'a pas de parent. Un agent ne peut pas etre son propre coordinateur (cycle de
 * longueur 1). Un coordinateur doit etre un agent EXISTANT (pas de reference
 * morte, meme garde que agent.pairs).
 *
 * @param {object} p
 * @param {string} p.agent slug de l'agent dont on fixe le coordinateur
 * @param {string|null|undefined} p.coordinateur cible proposee (null/"" = retrait)
 * @param {(slug:string)=>boolean} p.existe l'agent cible existe-t-il ?
 * @returns {{ok:true, val:string|null} | {ok:false, raison:string}}
 */
export function validerCible({ agent, coordinateur, existe }) {
  if (coordinateur == null || coordinateur === "") {
    return { ok: true, val: null };
  }
  const val = String(coordinateur);
  if (val === agent) {
    return { ok: false, raison: `un agent ne peut pas etre son propre coordinateur ("${agent}")` };
  }
  if (typeof existe === "function" && !existe(val)) {
    return { ok: false, raison: `coordinateur inconnu : "${val}" (aucun agent de ce slug)` };
  }
  return { ok: true, val };
}

/**
 * Les subordonnes DIRECTS d'un agent : DERIVES du scan des fiches (celles dont
 * le champ `coordinateur` pointe vers lui). Jamais stockes a cote. Trie stable.
 *
 * @param {{slug:string, coordinateur?:string|null}[]} fiches
 * @param {string} coordinateur slug de l'agent dont on veut les subordonnes
 * @returns {string[]}
 */
export function subordonnesDe(fiches, coordinateur) {
  if (!coordinateur) return [];
  return (fiches ?? [])
    .filter((f) => f && f.coordinateur === coordinateur && f.slug !== coordinateur)
    .map((f) => f.slug)
    .sort((a, b) => String(a).localeCompare(String(b)));
}
