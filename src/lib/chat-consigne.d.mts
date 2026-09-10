// Types de la projection d'une consigne posee par le MOTEUR (C6, 10/09). Module
// en .mjs pour rester chargeable par node (vecteurs) ET par le front. Meme
// patron que chat-inbound.mjs, assets-vue.mjs et liens-projet.mjs.

export interface ConsigneParams {
  agent: string;
  /** Le texte REELLEMENT envoye a l'agent, jamais un resume. */
  text?: string;
  /** Resume court compose par le moteur ("Importer le projet /x"). Absent =
   *  la bulle retombe sur le texte integral. */
  libelle?: string | null;
  /** D'ou part le tour ("intendance"). Absente ou inconnue = libelle generique. */
  origine?: string;
  at: string;
}

/** Leviers INJECTES par l'appelant : ce module ne lit ni process.env ni
 *  localStorage, sans quoi il serait intestable dans l'autre monde. */
export interface ConsigneLeviers {
  sansProvenance?: boolean;
  /** Le pave verbatim revient en tete de fil (remet l'option A). */
  paveVerbatim?: boolean;
  /** Le resume s'affiche et l'integrale n'est plus consultable. */
  repliAbsent?: boolean;
}

/** Forme d'une bulle de consigne. Assignable a ChatMessage (champs optionnels
 *  du cote de ChatMessage). */
export interface ConsigneBubble {
  role: "user";
  /** Ce qui s'AFFICHE : le resume court, ou l'integrale a defaut. */
  text: string;
  /** Le texte integral envoye a l'agent, pour le depli. Absent quand il n'y a
   *  rien de plus a montrer que le corps de la bulle. */
  consigne?: string;
  done: boolean;
  at: string;
  kind: "text";
  /** Absente sous le levier `consigne-sans-provenance` uniquement. */
  source?: { channel: "moteur"; via: string };
}

export declare const ORIGINES_CONNUES: Record<string, string>;

/** Libelle de provenance d'une origine. Jamais vide pour une origine posee. */
export declare function libelleOrigine(origine: unknown): string;

export declare function consigneBubble(
  p: ConsigneParams,
  leviers?: ConsigneLeviers,
): ConsigneBubble;
