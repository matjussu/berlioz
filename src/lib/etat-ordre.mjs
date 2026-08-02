// L'ETAT AFFICHE D'UN ORDRE - source unique, comme `status-agent.mjs` l'est
// pour les etats d'agent.
//
// POURQUOI CE FICHIER EXISTE. Le 01/08, clore un ordre a cesse d'impliquer
// qu'il soit livre : `clos ⊆ done` est devenu faux, et un ordre peut etre CLOS
// sans jamais avoir ete `done`. Trois endroits calculaient l'etat affiche, et
// ils ont ete corriges un par un, a des heures differentes :
//
//   - les deux listes d'alerte du moteur, le matin ;
//   - le planning du telephone, dans la foulee ;
//   - le pouls de l'ecran projet du telephone, seulement a la PR 11 ;
//   - le pouls du tableau de bord du BUREAU, pas du tout - il affichait « 2
//     ouvertes » quand le telephone affichait « 1 ouverte », sur les memes
//     donnees, et personne ne l'a vu pendant douze heures.
//
// Ce n'est pas un oubli, c'est la consequence mecanique d'un predicat REDIT a
// chaque endroit plutot que reutilise : corriger n'en corrige qu'un, et rien
// ne signale les autres. Le predicat vit donc ici, une fois.
//
// PUR ET SANS DEPENDANCE, comme `status-agent.mjs` : ce module est importe par
// le bundle du poste ET servi tel quel au telephone. Servir le fichier
// PHYSIQUE unique - et non une copie - est ce qui rend le desaccord impossible
// par construction plutot que par vigilance.

/**
 * Ce que l'ecran doit dire d'un ordre.
 *
 * `clos` l'emporte sur `status`, et l'ordre des deux n'est pas un detail :
 * clore est le geste de l'HUMAIN qui considere l'affaire finie, `done` est la
 * declaration de l'AGENT qui a livre. Un ordre peut etre clos sans etre livre
 * - c'est meme le premier geste humain reel du produit, le 01/08 a 12h48, sur
 * un ordre qui etait `acked`.
 *
 * @param {{clos?: unknown, status?: string}} o
 * @returns {string}
 */
export function etatOrdre(o) {
  return o?.clos ? "clos" : o?.status;
}

/**
 * Un ordre est-il ENCORE OUVERT, c'est-a-dire ni livre ni clos.
 *
 * Les deux sorties sont distinctes et aucune n'absorbe l'autre : un ordre
 * livre a ete rendu par un agent, un ordre clos a ete range par un humain. Les
 * compter ensemble effacerait le geste - c'est deja la raison pour laquelle le
 * moteur expose `counts.done` et `counts.clos` separement.
 */
export function estOuvert(o) {
  const e = etatOrdre(o);
  return e !== "done" && e !== "clos";
}

/** Un ordre a-t-il ete range par l'humain. */
export function estClos(o) {
  return etatOrdre(o) === "clos";
}
