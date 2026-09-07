// DEV-BRIDGE - evenements RETENUS pour re-envoi a CHAQUE connexion (Lot 3bis, 07/09).
//
// Le backlog du dev-bridge est a USAGE UNIQUE (splice a la 1re connexion). Certains
// evenements portent pourtant un ETAT que TOUT nouveau client doit voir des sa
// connexion, pas seulement le premier : c'est le motif de `supervisor.ready`, retenu
// et re-envoye a chaque connexion.
//
// `poste.journal` (journal des actions machine, lot 4) en fait partie : sinon la
// surface "Actions machine" affiche "aucune action" AU DEMARRAGE alors que le disque
// (poste-journal.ndjson) a des lignes - trou trouve par la recette de Matteo le 07/09
// (l'ecran n'etait le disque qu'APRES un geste). Le superviseur emet poste.journal
// des le ready ; ce module dit qu'il faut le RETENIR pour chaque connexion.
//
// PUR (isolable du serveur WS) pour etre falsifiable a sec. Le levier
// `poste-journal-connexion-coupee` coupe la retention -> une connexion sans geste ne
// recoit plus le journal -> le vecteur qui exige "l'ecran = le disque a la connexion"
// ROUGIT.

import { sabotaged } from "./sabotage.mjs";

/** Un evenement doit-il etre RETENU pour re-envoi a chaque connexion de client ? */
export function evenementRetenuPourConnexion(eventName) {
  if (eventName === "supervisor.ready") return true; // motif historique (loadLists)
  if (eventName === "poste.journal") return !sabotaged("poste-journal-connexion-coupee");
  return false;
}
