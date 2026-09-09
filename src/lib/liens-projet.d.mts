// Types des liens utiles d'un projet. Module en .mjs pour rester chargeable par
// node (moteur, tests) ET par la webview - meme patron que assets-vue.d.mts et
// contexte-detail.d.mts.

/** Un lien porte par le digest : forme UNIQUE, quelle que soit la forme ecrite
 *  sur le disque (`normaliserLiens` absorbe la map heritee). */
export interface LienProjet {
  /** Libelle en clair. Pour un lien herite de la map, c'est la cle resolue par
   *  le vocabulaire (`LIENS_CONNUS`), sinon la cle telle quelle. */
  label: string;
  /** Adresse utilisable, ou "" quand elle est absente ou refusee. */
  url: string;
  /** `"depot"` marque le lien qui EST le depot du projet. Absent sinon. */
  genre?: string;
  /** Present quand l'adresse ecrite a ete REFUSEE (schema autre que http/https).
   *  L'entree reste visible : une saisie ne disparait pas en silence. */
  refus?: "schema";
}

/** Le depot resolu. `source` dit d'ou vient l'adresse, ce qui permet a l'ecran
 *  de ne pas faire passer un calcul pour une saisie. */
export interface DepotResolu {
  url: string;
  source: "stocke" | "derive";
}

/** Leviers regle 9, INJECTES par l'appelant : le moteur lit `sabotaged()`
 *  (process.env), la webview lit `uiSabotaged()` (localStorage), et ce module ne
 *  peut connaitre ni l'un ni l'autre sans devenir intestable dans l'autre monde. */
export interface LeviersLiens {
  /** liens-url-brute : aucune adresse ne recoit de schema, « les-100.fr » reste
   *  un chemin relatif. */
  urlBrute?: boolean;
  /** liens-schema-non-filtre : tout schema passe, `javascript:` compris. */
  schemaNonFiltre?: boolean;
  /** liens-depot-toujours-derive : la resolution redevient la derivation seule,
   *  le comportement d'avant le 10/09. */
  depotToujoursDerive?: boolean;
  /** liens-icone-toujours-neutre : tous les hotes rendent le glyphe neutre. */
  iconeToujoursNeutre?: boolean;
}

export declare const GENRE_DEPOT: "depot";

export declare const LIENS_CONNUS: Record<string, string>;

export declare function libelleLien(cle: string): string;

export declare function repoWebUrl(remote: string | null | undefined): string | null;

/** "" = vide (accepte, rendu sans ancre), string = adresse avec schema,
 *  null = REFUSEE. */
export declare function adresseUtilisable(
  saisie: unknown,
  leviers?: LeviersLiens,
): string | null;

/** Accepte le tableau (forme d'aujourd'hui) et la map cle -> url (forme heritee
 *  encore sur le disque). Rend toujours le tableau. */
export declare function normaliserLiens(
  brut: LienProjet[] | Record<string, string> | null | undefined,
  leviers?: LeviersLiens,
): LienProjet[];

export declare function resoudreDepot(
  entree: { liens?: LienProjet[]; repos?: { available?: boolean; remote?: string | null }[] },
  leviers?: LeviersLiens,
): DepotResolu | null;

/** Rend un id que `IconeProvider` sait dessiner ; "non-attribue" par defaut. */
export declare function iconeDeLHote(url: string, leviers?: LeviersLiens): string;

/** Le depot d'abord, les liens saisis ensuite. Le depot n'apparait qu'une fois. */
export declare function listeLiensAffichee(
  liens: LienProjet[],
  depot: DepotResolu | null,
): LienProjet[];

/** Miroir d'ecriture de `listeLiensAffichee` : ce qu'il faut stocker quand le
 *  formulaire est valide. Un depot DERIVE et inchange n'est pas stocke. */
export declare function liensAEcrire(
  lignes: { label?: string; url?: string; genre?: string }[],
  depot: DepotResolu | null,
): LienProjet[];
