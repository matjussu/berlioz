// Les boutons qui tapent une commande à la place de l'utilisateur.
//
// Une touche Entrée envoyée à l'aveugle est dangereuse : devant une demande de
// permission elle l'accepte, et derrière un brouillon elle envoie le brouillon.
// On tape donc la commande sans Entrée, on relit l'écran, et on ne valide que si
// la ligne de saisie porte exactement la commande.

const INVITE = /^\s*[❯>]\s?/u;

export function saisiePorte(ecran: string[], commande: string): boolean {
  for (let i = ecran.length - 1; i >= 0; i--) {
    if (!INVITE.test(ecran[i])) continue;
    return ecran[i].replace(INVITE, "").trim() === commande;
  }
  return false;
}

/** Ce qu'il faut renvoyer pour retirer la commande tapée. */
export const effacer = (commande: string): string => "\x7f".repeat(commande.length);
