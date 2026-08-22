// QUOTA D'ABONNEMENT - magasin GLOBAL.
//
// POURQUOI GLOBAL, ET PAS DANS ObservedState. Le quota est celui de
// l'ABONNEMENT, donc partage par tous les agents. Le ranger dans l'etat d'un
// agent en ferait une valeur par agent : deux agents afficheraient "68 %"
// chacun et on croirait a deux consommations distinctes, alors que c'est la
// meme. C'est un indicateur de barre haute, jamais une colonne de ligne.
//
// REGLE PRODUIT, heritee de observability/state.mjs:5-11 et qui vaut ici plus
// qu'ailleurs : AFFICHER, NE PAS DECIDER. Cette valeur informe pour que
// l'HUMAIN arbitre. Aucun code ne doit la lire pour brider, ralentir ou
// arreter un agent de lui-meme. Origine : le 20/07, un agent a lu "77 %" sans
// base de comparaison et en a tire une consigne de bridage ; 70 % le matin et
// 77 % apres une matinee dense, la marge etait normale. Un chiffre brut sans
// point de comparaison ne fonde pas une decision de gestion.
//
// Consequence verifiable : `utilisation` ne doit apparaitre dans AUCUNE
// condition qui modifie un comportement. Elle est accumulee et exposee.
//
// ------------------------------------------------------------------------
// TROIS ETATS, ET ILS NE SE CONFONDENT PAS
//
//   "non-mesure"  aucun evenement recu. L'evenement SDK n'est emis QUE quand
//                 l'information CHANGE : avant le premier tour, il n'y a rien.
//                 Ce n'est pas 0 %, c'est l'absence de mesure.
//   "sans-objet"  les limites d'abonnement ne s'appliquent pas a cette session
//                 (cle API, Bedrock, Vertex). Il n'y aura jamais de valeur, et
//                 attendre indefiniment un chiffre serait mentir par silence.
//   "mesure"      au moins une fenetre a ete rapportee par le SDK.
//
// Mesure du 2026-07-26 dans le SDK 0.3.215 :
//   sdk.d.ts:4182  SDKRateLimitEvent { type:'rate_limit_event', rate_limit_info }
//   sdk.d.ts:4195  SDKRateLimitInfo { status, resetsAt?, rateLimitType?,
//                                     utilization?, ... }
// Aujourd'hui observability/state.mjs recevait cet evenement et n'en gardait
// qu'un drapeau booleen "rate-limit" dans les issues de sante : tout le reste
// etait jete. Ce module ne construit pas une mesure, il arrete d'en perdre.

import { sabotaged } from "../sabotage.mjs";
import { plusContraignantes } from "../../../src/lib/fenetres-quota.mjs";

// FENETRES EXPOSEES : TOUTES.
//
// Il y avait ici une liste de deux types, `["five_hour", "seven_day"]`, avec
// pour justification que Matteo n'en voulait que deux a l'ecran. La
// justification etait vraie et la consequence fausse : filtrer a la SOURCE ne
// reduisait pas l'affichage a deux, il jetait les deux autres mesures avant
// que quiconque puisse les comparer. Le 26/07, l'ecran a donc affiche 1 % de
// consommation hebdomadaire pendant que le compte etait a 98 % - la fenetre
// qui contraignait reellement Matteo (`seven_day_opus`) n'arrivait jamais
// jusqu'a lui.
//
// Le magasin garde donc TOUT ce que le SDK rapporte. Le choix de ce qu'on
// montre est un choix d'AFFICHAGE, il se fait en aval et il se calcule :
// src/lib/fenetres-quota.mjs retient la plus contraignante de chaque horizon.
// Deux jauges a l'ecran, quatre mesures dans le magasin, et la selection suit
// le changement de modele sans qu'on retouche une liste.

function etatVide() {
  return {
    // null = on ne sait pas encore si l'abonnement porte des limites.
    // C'est DIFFERENT de false, qui est une mesure d'amorcage negative.
    applicable: null,
    fenetres: {}, // rateLimitType -> { utilisation, statut, reinitialise_a, mesure_a }
    mesure_a: null,
    // Trace de l'amorcage, s'il a eu lieu. Sert a expliquer d'ou vient
    // `applicable` sans avoir a le deviner en lisant le code.
    amorce: null, // { mesure_a, session_id, agent }
  };
}

let etat = etatVide();

/** Remet le magasin a zero. Reserve aux vecteurs : un test ne doit jamais
 *  heriter de l'etat d'un autre. */
export function reinitialiser() {
  etat = etatVide();
}

/**
 * Applique un `rate_limit_event` du SDK.
 *
 * On ne garde QUE ce que l'evenement porte. Un champ absent reste absent :
 * `utilization` est optionnel au contrat, et fabriquer un 0 a sa place
 * transformerait "je ne sais pas" en "rien n'est consomme".
 *
 * @returns {boolean} vrai si l'etat a change (donc s'il faut emettre)
 */
export function appliquerEvenement(info, { agent = null, session_id = null, maintenant = new Date().toISOString() } = {}) {
  if (!info || typeof info !== "object") return false;
  const type = info.rateLimitType;
  if (!type) return false;

  const avant = JSON.stringify(etat.fenetres[type] ?? null);
  etat.fenetres[type] = {
    // `utilization` est OPTIONNEL au contrat SDK : absent -> null, jamais 0.
    utilisation: typeof info.utilization === "number" ? info.utilization : null,
    statut: info.status ?? null,
    // `resetsAt` est un nombre (epoch) au contrat. On le rend en ISO pour que
    // l'interface n'ait pas a deviner l'unite, et null s'il est absent.
    reinitialise_a:
      typeof info.resetsAt === "number" ? new Date(info.resetsAt * 1000).toISOString() : null,
    mesure_a: maintenant,
    agent,
    session_id,
  };
  // Recevoir un evenement PROUVE que les limites d'abonnement s'appliquent :
  // le SDK ne l'emet que pour les sessions claude.ai. C'est une mesure, pas
  // une supposition, et elle est plus forte que l'amorcage.
  etat.applicable = true;
  etat.mesure_a = maintenant;
  return JSON.stringify(etat.fenetres[type]) !== avant;
}

/**
 * AMORCAGE par la methode de controle du SDK.
 *
 * POURQUOI C'EST ACCEPTABLE malgre son nom
 * (`usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET`), qu'Anthropic
 * documente comme instable et susceptible de disparaitre sans preavis :
 *
 *  1. Elle n'est JAMAIS la source d'une valeur affichee comme MESUREE. Une
 *     fenetre issue de l'amorcage porte `amorce:true` et l'ecran la rend NON
 *     MESUREE (hachure), jamais un pourcentage - seuls les evenements du contrat
 *     stable produisent un % affiche. L'amorcage sert alors a deux choses, l'une
 *     et l'autre honnetes a l'ecran : repondre a la question binaire STABLE "cet
 *     abonnement porte-t-il des limites de plan ?" (`applicable`), et signaler
 *     qu'une fenetre EXISTE sans en affirmer le remplissage. La provenance
 *     `amorce` voyage jusqu'a `retenues` (plusContraignantes) et est declaree au
 *     type (agentHost.ts) pour que l'ecran la traite comme telle au lieu de la
 *     perdre. (Requalifie 22/08, Lot 2 faux-verts : avant, ce commentaire
 *     affirmait que l'amorcage ne fournissait AUCUNE valeur affichee, alors que
 *     le code en ecrivait une, rendue a tort comme mesuree.)
 *  2. Sa disparition ou son echec ne peut produire AUCUN affichage faux. On
 *     retombe sur `applicable = null` ("on ne sait pas encore") et sur des
 *     fenetres non mesurees. Le mode de degradation va vers l'aveu d'ignorance,
 *     jamais vers une affirmation.
 *  3. Sans elle, "sans objet" serait indiscernable de "pas encore mesure" :
 *     sur une cle API, aucun evenement n'arrive JAMAIS, et l'ecran attendrait
 *     indefiniment un chiffre qui ne viendra pas. Ce serait mentir par silence.
 *
 * Si un jour cette methode ment au lieu d'echouer (une utilisation inventee),
 * la fenetre reste rendue NON MESUREE (amorce:true) : le mensonge est borne a
 * la texture hachuree, pas a un pourcentage affirme.
 */
export function appliquerAmorce(reponse, { agent = null, session_id = null, maintenant = new Date().toISOString() } = {}) {
  if (!reponse || typeof reponse !== "object") return false;
  if (typeof reponse.rate_limits_available !== "boolean") return false;

  let change = false;
  // Un evenement recu prime : c'est la mesure du contrat stable. L'amorcage ne
  // peut que RENSEIGNER une ignorance, jamais contredire une mesure.
  // Levier : l'amorcage ecrase la mesure, donc une API declaree instable
  // reprend la main sur le contrat stable.
  if (etat.applicable === null || sabotaged("quota-amorce-prime")) {
    etat.applicable = reponse.rate_limits_available;
    change = true;
  }
  etat.amorce = { mesure_a: maintenant, session_id, agent };

  // Les fenetres de l'amorcage ne sont posees que si on n'a RIEN d'autre, et
  // elles portent leur provenance pour que l'ecran puisse la dire.
  const fen = reponse.rate_limits ?? null;
  if (fen && etat.applicable) {
    for (const [type, v] of Object.entries(fen)) {
      if (!v || (etat.fenetres[type] && !sabotaged("quota-amorce-prime"))) continue;
      if (typeof v.utilization !== "number") continue;
      etat.fenetres[type] = {
        utilisation: v.utilization,
        statut: null,
        reinitialise_a: v.resets_at ?? null,
        mesure_a: maintenant,
        agent,
        session_id,
        // Marque explicite : cette fenetre vient d'une API instable. L'ecran
        // n'a pas a la traiter differemment, mais une enquete doit pouvoir
        // remonter a sa source sans relire ce fichier.
        amorce: true,
      };
      etat.mesure_a = maintenant;
      change = true;
    }
  }
  return change;
}

/**
 * Vue publique. Rend un ETAT nomme, jamais un nombre nu : c'est l'etat qui dit
 * a l'interface quoi rendre, et il n'y a aucun chemin ou l'absence de mesure
 * ressemble a zero.
 */
export function vuePublique() {
  // Levier : on annonce une mesure la ou il n'y en a aucune. C'est le
  // mensonge exact que ce lot doit rendre impossible - "pas encore mesure"
  // devenu un pourcentage.
  if (sabotaged("quota-invente")) {
    // Le mensonge doit avoir la FORME d'une vue honnete, `retenues` comprises.
    // Un sabotage qui rend une structure incomplete ne teste plus le mensonge
    // qu'on vise, il fait planter les lecteurs sur un champ absent - et un
    // vecteur qui plante est un vecteur qui ne conclut pas.
    const fenetres = [
      { type: "five_hour", utilisation: 68, statut: "allowed", reinitialise_a: null, mesure_a: null },
    ];
    return {
      etat: "mesure",
      raison: null,
      fenetres,
      retenues: plusContraignantes(fenetres),
      mesure_a: null,
    };
  }
  if (etat.applicable === false) {
    return {
      etat: "sans-objet",
      raison:
        "Les limites de plan ne s'appliquent pas a cette session (cle API, Bedrock ou Vertex).",
      fenetres: [],
      mesure_a: null,
    };
  }
  // Ordre de sortie STABLE : `Object.keys` suit l'ordre d'insertion, donc
  // l'ordre d'arrivee des evenements, qui n'a aucune raison d'etre le meme
  // d'une session a l'autre. Un ordre instable ferait bouger l'ecran et les
  // captures sans que rien n'ait change.
  const fenetres = Object.keys(etat.fenetres)
    .sort()
    .map((t) => ({ type: t, ...etat.fenetres[t] }));
  if (!fenetres.length) {
    return {
      etat: "non-mesure",
      raison:
        "Le moteur n'a recu aucune mesure de quota. L'evenement n'est emis qu'au changement : il n'y en a pas avant le premier tour.",
      fenetres: [],
      mesure_a: null,
    };
  }
  return {
    etat: "mesure",
    raison: null,
    fenetres,
    // CE QUE L'ECRAN MONTRE, calcule ici pour que le choix soit verifiable a
    // sec, sans navigateur. `fenetres` reste complet a cote : on n'a pas
    // remplace un filtre en dur par un autre, on a ajoute une lecture.
    retenues: plusContraignantes(fenetres),
    mesure_a: etat.mesure_a,
  };
}

/** Lecture brute, pour les vecteurs. Jamais consommee par une surface. */
export function etatInterne() {
  return JSON.parse(JSON.stringify(etat));
}
