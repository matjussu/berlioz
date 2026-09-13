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
  /** Taille en octets. OPTIONNELLE, et c'est deliberé : seul `resumerAssets` la
   *  lit, et il compte une entree sans taille pour zero plutot que de rendre le
   *  resume entier illisible. L'ajouter a la forme acceptee est un elargissement
   *  assume du contrat minimal decrit en tete de ce fichier (lot 4c). */
  bytes?: number;
}

/** Leviers regle 9, INJECTES par le composant (uiSabotage est localStorage-only,
 *  donc inerte sous node : le test les passe a la main). */
export interface LeviersAssets {
  /** assets-tri-par-chemin : retour a l'ordre du moteur, le defaut d'avant. */
  triSuitLeChemin?: boolean;
  /** assets-recherche-inerte : le filtre rend tout, la barre est peinte. */
  rechercheInerte?: boolean;
  /** assets-compte-extrapole : le compte par famille repasse par l'echantillon
   *  extrapole de la maquette au lieu d'un passage sur chaque document. */
  compteExtrapole?: boolean;
}

/** Une famille du pied du tiroir, et les types qu'elle reclame. */
export interface FamilleTiroir {
  cle: string;
  titre: string;
  kinds: string[];
}

/** Un compte rendu a l'ecran : une famille, son libelle, son effectif REEL. */
export interface CompteFamille {
  cle: string;
  titre: string;
  n: number;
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

/** Les familles du PIED DU TIROIR. Ce n'est pas le groupement retire le 10/09 :
 *  il coupait la liste en blocs a en-tetes, ceci ne fait que compter. */
export declare const FAMILLES_TIROIR: readonly FamilleTiroir[];

/** Le compte par famille, REEL (un passage par document), jamais extrapole.
 *  Les familles a zero ne sont pas rendues ; la somme des `n` vaut `total`. */
export declare function compterFamilles(
  assets: AssetVue[],
  leviers?: LeviersAssets,
): { total: number; familles: CompteFamille[] };

/** « 84 · 212 Mo » : les deux chiffres portent sur LA LISTE. Ce que la liste
 *  ignore est dit a cote, par `assets_scan.tronque`. */
export declare function resumerAssets(assets: AssetVue[]): {
  nombre: number;
  octets: number;
};

/** Octets en francais, base 1024 - celle que l'app emploie deja pour dire une
 *  taille a l'utilisateur (AgentSetup.tsx l.276-277). */
export declare function formatOctets(n: number): string;
