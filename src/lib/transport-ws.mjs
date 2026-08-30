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

// CANAL D'ENVOI RPC (Lot 3.1c, 2e bug du cold-start, mesure 29/08).
//
// LE DEFAUT. Le fix foreground du Lot 3.1b pose `this.child` = le PROCESS moteur
// WSL (wsl.exe) UNIQUEMENT pour le cycle de vie (kill-on-close) - son commentaire
// le dit noir sur blanc : "le protocole reste WS". Mais request() routait l'envoi
// par `if (this.child)` : en chemin B (WS), une fois le moteur reveille, `this.child`
// EST pose -> les requetes (agent.list...) partaient dans le STDIN de wsl.exe/
// dev-bridge, que dev-bridge NE LIT PAS pour le RPC (il route les messages WS vers
// le superviseur, pas son propre stdin). Envoi perdu -> pas de reponse -> loadLists
// ne complete jamais -> phase jamais "ready" -> app figee, EN SILENCE. La reception
// (ws.onmessage -> onData) marchait, d'ou "l'app connecte mais ne peuple pas".
// Chemin A (stdio) et chemin B "chaud" (Lot 2, sans reveil) marchaient car `this.child`
// y valait respectivement le sidecar (bon canal) ou null (-> else this.ws).
//
// LA REGLE. Le canal RPC suit le TRANSPORT, pas "un child existe-t-il ?". Si une
// socket WS est presente, le RPC passe par elle (chemin B) ; le child n'est alors
// que le cycle de vie. Sinon on ecrit dans le stdin du child (chemin A). Rien ->
// l'appelant jette (agent-host non demarre).

/**
 * Par quel canal envoyer une requete RPC ?
 * @param {boolean} aWs    une socket WS est-elle presente ? (chemin B)
 * @param {boolean} aChild un process enfant est-il present ? (sidecar stdio, ou
 *                         moteur WSL lifecycle-only en chemin B)
 * @returns {"ws"|"child"|null} "ws" prioritaire (le WS est le protocole quand il
 *   existe) ; "child" = stdio chemin A ; null = rien de demarre.
 */
export function choisirCanalEnvoi(aWs, aChild) {
  if (aWs) return "ws";
  if (aChild) return "child";
  return null;
}

// HOTE DU PONT LOOPBACK (Lot 3.2, accord de famille d'adresse). SOURCE UNIQUE
// importee par les DEUX bouts : l'app (agentHost.ts, cote client -> BRIDGE_URL)
// et le moteur (dev-bridge.mjs, cote serveur -> bind). Un seul point -> l'accord
// de famille tient PAR CONSTRUCTION (les deux bouts ne peuvent pas diverger).
//
// POURQUOI 127.0.0.1 ET PAS `localhost` NI `::`. Mesure live du 30/08 (preuve
// 3.2, session PC Matteo) : `localhost` resout `::1` (IPv6) d'abord sous Windows
// (ESTAB mesure [::1]:xxxxx<->[::1]:8790), donc un bind IPv4-seul aurait laisse
// l'app sans reponse ("::1 failed" dans Test-NetConnection). Trois faits mesures
// (sonde node:http+net, 30/08) : (a) aucun `host` UNIQUE ne donne dual-stack
// LOOPBACK-seul ; `::` donne dual-stack mais TOUTES interfaces -> expose le RPC
// superviseur au reseau WSL, ce que le Lot 3.2 ferme ; (b) le forwarding
// Windows->WSL vers `127.0.0.1` est PROUVE (TcpTestSucceeded), celui vers un bind
// `::1`-seul ne l'est pas isolement ; (c) un bind IPv4 n'est PAS joint par un
// client ::1 et vice-versa (ECONNREFUSED). On choisit donc IPv4 EXPLICITE des
// deux cotes : deterministe (fin de l'ambiguite localhost->famille), loopback-seul
// (pas d'expo reseau), et sur le seul chemin de forwarding prouve.
//
// Le template d'URL `ws://${host}:${port}` (agentHost) n'encadre pas l'IPv6
// (`[::1]`) : rester en IPv4 evite aussi ce piege. Un jour dual-stack loopback =
// DEUX listeners (mesure ligne F de la sonde), a rouvrir explicitement si besoin.
export const PONT_LOOPBACK_HOST = "127.0.0.1";

/**
 * Un client sur `clientHost` peut-il joindre un serveur binde sur `bindHost` ?
 * MODELE de la reachability par famille, cale sur la mesure du 30/08 (sonde
 * node:http+net, scratchpad/probe-family.mjs ; verite OS, `ws` wrappe http) :
 * un bind IPv4 (127.0.0.1) n'accepte QUE l'IPv4 ; un bind IPv6 loopback (::1)
 * QUE l'IPv6 ; un bind non specifie / `::` accepte les deux (dual-stack) MAIS
 * ecoute toutes interfaces. Sert au vecteur de falsification (levier famille) ;
 * le test d'integration `sidecar/test-bind-family.mjs` confronte ce modele au
 * comportement REEL (bind+connect), il ne se contente pas de ce predicat.
 * @param {string} clientHost ex "127.0.0.1" ou "::1"
 * @param {string|undefined} bindHost hote de bind ("127.0.0.1", "::1", "::", undefined=*)
 * @returns {boolean}
 */
export function clientAtteintBind(clientHost, bindHost) {
  const familleClient = clientHost.includes(":") ? 6 : 4;
  if (bindHost === undefined || bindHost === "::" || bindHost === "0.0.0.0") {
    // Non specifie / unspecified : dual-stack (accepte les deux familles).
    return true;
  }
  const familleBind = bindHost.includes(":") ? 6 : 4;
  return familleClient === familleBind;
}
