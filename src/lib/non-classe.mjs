// LE PROJET ABSENT - une seule ecriture, lue par les deux bouts.
//
// CE QUI S'EST PASSE (mesure du 01/08). Le moteur emettait `__non-classe__`
// (aggregate.mjs) et les deux ecrans comparaient a `non-classe`
// (Planning.tsx, FicheOrdre.tsx). Deux litteraux, deux fichiers, personne pour
// les confronter. Consequences :
//
//   - le badge « non rattaché » du planning ne s'est JAMAIS affiche ;
//   - la fiche d'ordre rendait `projet __non-classe__` en clair a l'ecran,
//     c'est-a-dire un identifiant interne montre a l'utilisateur.
//
// POURQUOI CA A SURVECU SI LONGTEMPS : aucune fixture ne portait d'ordre sans
// projet. Les huit du decor declaraient toutes `project: "berlioz"`. Le cas
// n'etait pas mal teste, il n'etait pas teste du tout - et un ecran qu'aucun
// vecteur ne charge ne rougit pas, il se tait.
//
// LE CORRECTIF N'EST PAS D'ALIGNER LES DEUX LITTERAUX. Aligner, c'est remettre
// deux ecritures d'accord un jour donne, et laisser la prochaine divergence
// arriver de la meme facon. Ce module est la SEULE ecriture ; le front l'importe
// par `@/lib/non-classe.mjs`, le sidecar par chemin relatif. C'est la convention
// deja etablie ici par `fenetres-quota.mjs` et `status-agent.mjs`.
//
// Le prefixe et le suffixe `__` sont conserves : ils marquent une valeur
// RESERVEE, qu'aucun slug de projet reel ne peut prendre. C'est ce qui empeche
// un projet nomme "non-classe" de se confondre avec l'absence de projet.

/** Valeur portee par un ordre qui ne declare aucun projet. Jamais un slug reel. */
export const NON_CLASSE = "__non-classe__";

/**
 * Un ordre est-il sans projet ?
 *
 * Traite AUSSI l'absence et la chaine vide, et c'est deliberé : selon le
 * chemin, un ordre sans projet arrive avec le sentinelle, avec `null`, ou sans
 * le champ du tout (`aggregate.mjs` pose le sentinelle, la projection mobile
 * transporte ce qu'elle a recu). Un ecran qui ne reconnaitrait qu'une des trois
 * formes retomberait dans le defaut d'origine par une autre porte.
 */
export function estNonClasse(projet) {
  return !projet || projet === NON_CLASSE;
}

/**
 * Ce qu'un ECRAN doit dire du projet d'un ordre. `null` = il n'y a rien a dire,
 * l'appelant choisit sa formulation.
 *
 * Rend la valeur RESERVEE invisible a l'utilisateur : c'est la garantie que la
 * chaine technique ne peut pas fuir a l'ecran, meme si un nouvel ecran oublie
 * de tester le cas.
 */
export function libelleProjet(projet) {
  return estNonClasse(projet) ? null : projet;
}
