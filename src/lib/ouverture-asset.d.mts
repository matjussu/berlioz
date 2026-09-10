// Types de l'ouverture d'un asset dans l'application du systeme. Module en .mjs
// pour rester chargeable par node (tests) ET par la webview - meme patron que
// assets-vue.d.mts.

export interface ReponseChemin {
  ok: boolean;
  /** Le chemin tel que l'hote sait le resoudre (traduit en Windows si besoin). */
  chemin?: string;
  /** Vrai quand le moteur a traduit un chemin POSIX vers la forme de l'hote. */
  traduit?: boolean;
  /** Pourquoi il n'y a pas de chemin a ouvrir. Present quand ok vaut false. */
  raison?: string;
}

export interface DepsOuverture {
  /** Appel de project.asset.open. */
  demanderChemin: () => Promise<ReponseChemin>;
  /** openPath cote hote (import dynamique du plugin opener). */
  ouvrirChemin: (chemin: string) => Promise<void>;
}

/** Levier regle 9, INJECTE par le composant (uiSabotage est localStorage-only,
 *  donc inerte sous node : le test le passe a la main). */
export interface LeviersOuverture {
  /** open-echec-silencieux : l'echec redevient muet, comme avant le 10/09. */
  echecSilencieux?: boolean;
}

export interface ResultatOuverture {
  ouvert: boolean;
  /** Ce qu'il faut dire a l'ecran. null quand le fichier s'est ouvert. */
  message: string | null;
}

export declare function ouvrirAsset(
  deps: DepsOuverture,
  leviers?: LeviersOuverture,
): Promise<ResultatOuverture>;
