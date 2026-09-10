// Types de la vue des assets (filtre / tri). Module en .mjs pour rester
// chargeable par node (tests) ET par la webview - meme patron que
// colonnes-planning.d.mts et contexte-detail.d.mts.
//
// Le groupement par familles est retire le 10/09 (recette Matteo, ordre
// 2026-09-10-1254) : `FAMILLES`, `FamilleAssets` et `GroupeAssets` partent avec
// lui. Un type sans porteur est du code mort qui se fait passer pour un contrat.
//
// La forme acceptee est volontairement MINIMALE : ce module ne lit que `path`,
// `kind` et `mtime` d'un asset. Redeclarer ici AssetEntry en entier obligerait a
// le maintenir en double, pour des champs dont ce module ne fait rien.

// PAS d'index signature `[k: string]: unknown` ici : elle rendrait AssetEntry
// (qui n'en a pas) non assignable, et les appelants perdraient leur type
// concret. Les fonctions sont GENERIQUES sur T extends AssetVue : elles rendent
// ce qu'on leur a donne, AssetEntry compris.
export interface AssetVue {
  path: string;
  kind: string;
  mtime: string;
}

/** Leviers regle 9, INJECTES par le composant (uiSabotage est localStorage-only,
 *  donc inerte sous node : le test les passe a la main). */
export interface LeviersAssets {
  /** assets-tri-par-chemin : retour a l'ordre du moteur, le defaut d'avant. */
  triSuitLeChemin?: boolean;
  /** assets-recherche-inerte : le filtre rend tout, la barre est peinte. */
  rechercheInerte?: boolean;
}

export declare function nomAsset(chemin: string): string;

export declare function parDateDesc(a: AssetVue, b: AssetVue): number;

export declare function filtrerAssets<T extends AssetVue>(
  assets: T[],
  requete: string,
  leviers?: LeviersAssets,
): T[];

/** La liste a rendre : plate, triee par date de modification decroissante.
 *  Rend une COPIE - la liste d'entree (celle du digest) n'est jamais mutee. */
export declare function listerAssets<T extends AssetVue>(
  assets: T[],
  leviers?: LeviersAssets,
): T[];
