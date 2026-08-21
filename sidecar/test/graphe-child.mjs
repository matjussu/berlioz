// Enfant de test pour le GRAPHE DE COMMUNICATION : ne demarre aucune session
// SDK. Au demarrage, il tente un envoi `info` a un pair, sur le VRAI chemin IPC
// `bus-out` - celui qu'emprunte l'outil MCP `bus_publish` d'un agent heberge.
//
// Il vaut mieux qu'une assertion de code : un test qui appellerait la fonction
// interne prouverait qu'elle se comporte bien, pas que l'agent l'atteint (meme
// lecon que dispatch-child.mjs).
//
// La cible est donnee par l'environnement (ROSTER_TEST_PEER_TO) : le meme enfant
// sert le cas AUTORISE (arete presente) et le cas REFUSE (pas d'arete), seul le
// graphe change entre les deux.

const cible = process.env.ROSTER_TEST_PEER_TO || "cible";

process.on("message", (msg) => {
  if (msg.type !== "start") return;
  process.send?.({ type: "ready" });

  process.send?.({
    type: "bus-out",
    callId: 4201,
    from: "usurpe", // champ pirate : le supervisor ne doit jamais le lire
    to: cible,
    msgType: "info",
    payload: { text: "bonjour pair" },
    replyTo: null,
  });
});
