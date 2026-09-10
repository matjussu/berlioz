// Types de l'ouverture d'un asset dans l'application du systeme. Module en .mjs
// pour rester chargeable par node (tests) ET par la webview - meme patron que
// assets-vue.d.mts.
//
// Depuis l'ordre 2026-09-10-1908, c'est LE MOTEUR qui ouvre : l'ecran n'a plus
// de `ouvrirChemin` a fournir, et le plugin opener n'est plus appele du tout.

export interface ReponseOuverture {
  ok: boolean;
  /** Vrai quand le moteur a REELLEMENT lance la commande d'ouverture. Un `ok`
   *  sans `lance` n'est pas un succes : voir ouverture-asset.mjs. */
  lance?: boolean;
  /** Le chemin tel qu'il a ete passe a l'hote (traduit en Windows si besoin). */
  chemin?: string;
  /** Vrai quand le moteur a traduit un chemin POSIX vers la forme de l'hote. */
  traduit?: boolean;
  /** Pourquoi rien n'a ete ouvert. Present quand ok vaut false. */
  raison?: string;
}

export interface DepsOuverture {
  /** Appel de project.asset.open. */
  demanderOuverture: () => Promise<ReponseOuverture>;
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
