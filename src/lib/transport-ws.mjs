// DECISIONS DU TRANSPORT WS (extrait pour testabilite, regle 9).
//
// La logique de reconnexion vit dans agentHost.ts, non chargeable en node (imports
// Tauri + import.meta.env). On extrait ICI la DECISION pure "faut-il relancer une
// reconnexion sur cette fermeture ?", pour qu'un vecteur la confronte a sec (le
// vrai code, pas un modele - agentHost.ts l'importe et l'appelle).
//
// LE DEFAUT CORRIGE (mesure live du 29/08, app figee 13 min sur "Demarrage du
// moteur local" alors que le moteur avait ses 5 agents). Au cold-start :
//   1. le 1er #connecterWs echoue (moteur down) ; sous WebView2 `onclose` fire
//      MEME quand la socket ne s'est JAMAIS ouverte (Node, lui, ne fire pas) ;
//   2. l'ancien onclose relancait #reconnecter sur `!arretVoulu` seul, SANS
//      regarder si la socket s'etait ouverte -> une boucle de reconnexion
//      demarrait ;
//   3. EN MEME TEMPS le reject caught lancait #lancerMoteurWSL + #connecterAvecBackoff.
//   -> DEUX mecanismes de reconnexion concurrents -> DEUX connexions WS (mesure
//      ss : 2 ESTABLISHED [::1] de l'app). Or le pont dev-bridge est mono-client
//      (push -> derniere socket) : la reponse `agent.list` qui debloque
//      phase->"ready" (useRoster) partait vers la mauvaise socket -> loadLists ne
//      completait jamais -> ecran fige, en SILENCE.
//
// LA CORRECTION. On ne relance une reconnexion que sur une coupure SUBIE : une
// socket qui s'etait OUVERTE puis est tombee. Un echec de 1re connexion (jamais
// ouverte) est deja gere par l'appelant (#connecterAvecBackoff au cold-start, ou
// le reject du demarrage), donc le laisser AUSSI declencher #reconnecter est la
// fuite. Invariant restaure : au cold-start, UNE seule connexion est poursuivie a
// la fois -> le mono-client redevient correct par construction.

/**
 * Faut-il relancer une reconnexion apres la fermeture d'une socket ?
 * @param {boolean} ouvert   la socket s'etait-elle OUVERTE avant de fermer ?
 * @param {boolean} arretVoulu fermeture VOULUE (stop delibere) ?
 * @returns {boolean} true SEULEMENT pour une coupure subie d'une socket ouverte.
 */
export function doitReconnecter(ouvert, arretVoulu) {
  return ouvert && !arretVoulu;
}
