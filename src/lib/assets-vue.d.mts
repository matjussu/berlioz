// Types de la vue des assets (filtre / tri / groupement). Module en .mjs pour
// rester chargeable par node (tests) ET par la webview - meme patron que
// colonnes-planning.d.mts et contexte-detail.d.mts.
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

export interface FamilleAssets {
  titre: string;
  kinds: string[];
}

export interface GroupeAssets<T = AssetVue> {
  titre: string;
  items: T[];
}

/** Leviers regle 9, INJECTES par le composant (uiSabotage est localStorage-only,
 *  donc inerte sous node : le test les passe a la main). */
export interface LeviersAssets {
  /** assets-tri-par-chemin : retour a l'ordre du moteur, le defaut d'avant. */
  triSuitLeChemin?: boolean;
  /** assets-recherche-inerte : le filtre rend tout, la barre est peinte. */
  rechercheInerte?: boolean;
}

export declare const FAMILLES: FamilleAssets[];

export declare function nomAsset(chemin: string): string;

export declare function parDateDesc(a: AssetVue, b: AssetVue): number;

export declare function filtrerAssets<T extends AssetVue>(
  assets: T[],
  requete: string,
  leviers?: LeviersAssets,
): T[];

export declare function grouperAssets<T extends AssetVue>(
  assets: T[],
  leviers?: LeviersAssets,
): GroupeAssets<T>[];
