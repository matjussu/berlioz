// Fil enrichi (Lot 6). Ce que le fil montre EN DIRECT quand l'agent travaille.
// Tout vient d'un état DÉJÀ mesuré (observed : busy, current_tool, shells) et des
// messages du fil ; ce module ne mesure rien, il PROJETTE. Pur, partagé
// front/vecteurs (patron etat-agent.mjs / contexte-detail.mjs). Les durées "en
// direct" sont calculées au rendu (useMaintenant), pas ici : ce module reste
// déterministe et testable.

/**
 * Activité en cours d'un agent, dérivée de l'observabilité.
 *  - reflechit : l'agent TRAVAILLE mais sans outil en cours (il pense / rédige).
 *  - outil     : l'outil courant (avec started_at pour la durée), ou null.
 *  - shells    : les commandes bash EN COURS (running), avec leur texte et
 *                started_at pour la durée. Tableau vide si aucune.
 *
 * FALSIFICATION règle 9 - reflechit-ment : sous ce levier (injecté depuis
 * uiSabotaged, localStorage-only), "réfléchit" est affiché à tort - même au
 * repos ou pendant qu'un outil tourne. Un indicateur de réflexion qui ne
 * s'éteint jamais est le faux-vert qu'on interdit.
 *
 * @returns {{busy: boolean, reflechit: boolean, outil: object|null, shells: any[]}}
 */
export function activiteEnCours(observed, { sabote = false } = {}) {
  const busy = !!observed?.busy;
  const outil = observed?.current_tool ?? null;
  const shells = observed?.shells?.running ?? [];

  let reflechit = busy && !outil;
  if (sabote) reflechit = true; // FORME INTERDITE : réfléchit affiché sans travail réel.

  return { busy, reflechit, outil, shells };
}

/**
 * État courant AFFICHÉ par la zone d'activité (refonte chat, lot C). Raffine
 * `activiteEnCours` en séparant "réfléchit" de "écrit" : sans outil, un agent
 * qui TRAVAILLE peut penser OU rédiger, et la maquette (EtatsRetenu.dc.html) les
 * distingue (barres vs crayon). Le signal existe déjà : le dernier message de
 * l'agent est EN FLUX (`role === "assistant" && done === false`), le même !done
 * qui allume le curseur de flux dans le fil. On ne mesure rien de neuf, on lit un
 * état déjà porté.
 *
 * FALSIFICATION règle 9 - ecrit-lu-comme-reflechit : sous ce levier, un agent qui
 * rédige se lit "réfléchit" (la distinction s'efface). Le vecteur qui exige
 * "l'agent en flux dit Écrit" doit alors rougir.
 *
 * @returns {{busy, reflechit, ecrit, outil, shells}}
 */
export function etatActivite(observed, messages, { sabote = false, saboteEcrit = false } = {}) {
  const a = activiteEnCours(observed, { sabote });
  const liste = Array.isArray(messages) ? messages : [];
  const dernier = liste[liste.length - 1];
  const enFlux = !!(dernier && dernier.role === "assistant" && dernier.done === false);
  // "reflechit-ment" (sabote) force déjà reflechit=true : écrit reste éteint sous lui.
  let ecrit = a.busy && !a.outil && enFlux && !sabote;
  let reflechit = a.reflechit && !ecrit;
  if (saboteEcrit) {
    // Le flux ne se lit plus "écrit" : il retombe dans "réfléchit".
    ecrit = false;
    reflechit = a.busy && !a.outil;
  }
  return { ...a, reflechit, ecrit };
}

/**
 * Début du tour COURANT, ou null si on ne peut pas le mesurer honnêtement.
 *
 * GARDE ANTI FAUX-VERT (demande Jarvis) : la durée du tour ne doit jamais être
 * gonflée. Le début = le `at` du dernier message user (le case user-msg du
 * reducer rouvre le tour). MAIS si un assistant TERMINÉ le suit, le tour qu'il a
 * déclenché est FINI : un tour busy courant est alors un NOUVEAU tour, déclenché
 * autrement (bus / agent-agent / cold-start, dont la bulle viendra au Lot 7).
 * Utiliser le vieux `at` afficherait une durée périmée -> on rend null (NonMesure).
 *
 * @returns {string|null} l'ISO du début, ou null si absent/périmé.
 */
export function debutTourValide(messages) {
  const liste = Array.isArray(messages) ? messages : [];
  let iu = -1;
  for (let i = liste.length - 1; i >= 0; i--) {
    if (liste[i]?.role === "user") {
      iu = i;
      break;
    }
  }
  if (iu === -1) return null; // aucun message user : pas de tour mesurable.
  // Un assistant TERMINÉ après le user msg = le tour déclenché par ce user msg
  // est clos ; le busy courant ne lui appartient plus.
  for (let i = iu + 1; i < liste.length; i++) {
    if (liste[i]?.role === "assistant" && liste[i]?.done) return null;
  }
  return liste[iu].at ?? null;
}
