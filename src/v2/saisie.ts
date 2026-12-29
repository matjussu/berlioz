// Les boutons qui tapent une commande à la place de l'utilisateur.
//
// Une touche Entrée envoyée à l'aveugle est dangereuse : devant une demande de
// permission elle l'accepte, et derrière un brouillon elle envoie le brouillon.
// On tape donc la commande sans Entrée, on relit l'écran, et on ne valide que si
// la ligne de saisie porte exactement la commande.
//
// Relevé le 29/12/2026 sur Claude Code 2.1.358 : la ligne de saisie est entre deux
// filets, et le menu des commandes s'ouvre dessous avec, lui aussi, un « ❯ » devant
// la commande qu'Entrée lancerait.

const INVITE = /^\s*[❯>]\s?/u;
const FILET = /^\s*─{10,}/u;

export function saisiePorte(ecran: string[], commande: string): boolean {
  for (let i = ecran.length - 2; i > 0; i--) {
    if (!INVITE.test(ecran[i]) || !FILET.test(ecran[i - 1]) || !FILET.test(ecran[i + 1])) continue;
    if (ecran[i].replace(INVITE, "").trim() !== commande) return false;
    const choisie = ecran.slice(i + 2).find((l) => INVITE.test(l));
    return !choisie || choisie.replace(INVITE, "").trim().split(/\s+/)[0] === commande;
  }
  return false;
}

/** Ce qu'il faut renvoyer pour retirer la commande tapée. */
export const effacer = (commande: string): string => "\x7f".repeat(commande.length);
