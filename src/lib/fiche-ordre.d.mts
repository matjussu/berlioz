// Types de la fiche d'ordre ouverte. Module en .mjs pour rester chargeable par
// node (vecteur et test unitaire) ET par le navigateur. Meme patron que
// colonnes-planning.d.mts / plan-agent.d.mts.

import type { OrderView } from "./agentHost";

/** Leviers regle 9 INJECTES (le composant passe la copie quand `uiSabotaged`
 *  est actif ; le test node la passe directement). Inerte en production. */
export interface LeviersFicheOrdre {
  /** La copie posee a l'ouverture. Quand elle est fournie, elle est rendue
   *  TELLE QUELLE : c'est le comportement d'avant le lot 3b, et le vecteur qui
   *  exige la fraicheur doit alors rougir. */
  ficheFigeeALOuverture?: OrderView | null;
}

/**
 * L'ordre a rendre dans la fiche, depuis la liste DU MOMENT.
 * `null` si aucune fiche n'est ouverte, ou si l'identifiant ne resout plus -
 * auquel cas la fiche se ferme d'elle-meme (elle ne survit pas a son referent).
 */
export declare function ficheDeLaListe(
  ordres: OrderView[] | null | undefined,
  id: string | null | undefined,
  leviers?: LeviersFicheOrdre,
): OrderView | null;

/**
 * Les ordres en aval de la fiche, derives de la fiche FRAICHE (et non des
 * `aval_ids` d'une copie perimee, qui etait le defaut d'avant le lot 3b).
 */
export declare function avalDeLaFiche(
  ordres: OrderView[] | null | undefined,
  fiche: OrderView | null | undefined,
): OrderView[];
