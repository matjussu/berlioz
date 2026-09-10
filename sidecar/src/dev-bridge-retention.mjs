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
// `quota.observed` (refonte V7, lot 0b, 11/09) EST LE MEME MOTIF, et il portait le
// defaut le plus couteux des trois parce qu'il se rattrape le plus tard.
//
// Le superviseur n'emet cet evenement QU'AU CHANGEMENT de la vue publique
// (`aChange`, usage-oauth.mjs : comparer a la derniere vue EMISE est ce qui rend la
// peremption observable, et c'est un bon choix - mais il a un revers). Un client qui
// se connecte APRES l'emission ne la recoit jamais, et comme la vue ne rebouge qu'au
// prochain changement reel de pourcentage, il peut afficher "non mesure" pendant des
// heures alors que le moteur, lui, a la mesure. L'ecran ne ment pas - il avoue - mais
// il avoue une ignorance qui n'est plus la sienne.
//
// Trois chemins mènent a ce cas, et aucun n'est rare :
//   - le backlog du pont est a USAGE UNIQUE (splice a la 1re connexion) : une
//     connexion ephemere - poser un decor de test, un onglet qu'on ferme - le
//     CONSOMME, et la page suivante ne le verra pas ;
//   - un rechargement de la webview arrive apres l'emission ;
//   - `quota.get`, lu par le front a `supervisor.ready`, peut tomber AVANT que la
//     premiere mesure (un GET reseau, 10 s de timeout) ait abouti.
// Temoin : le vecteur `18-donnees-mesurees` de berlioz-surfaces attend le libelle
// "Quota 5 h" et echouait par intermittence. Mesure du 2026-09-11 : sur deux runs
// consecutifs du meme arbre, la barre haute affiche 35 % / 62 % au premier et le
// creux "non mesure" au second, sans qu'une seule ligne ait change.
//
// C'est le motif "un evenement au changement, sans relecture" : emis une fois,
// jamais rejoue, donc invisible pour qui arrive apres.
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
  if (eventName === "quota.observed") return !sabotaged("quota-non-rejoue");
  return false;
}
