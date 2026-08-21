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

  // Depuis le cold-start par message (22/08), un envoi autorise vers un agent
  // ARRETE le DEMARRE. Si cet enfant est la CIBLE cold-startee (mySlug === cible),
  // publier vers `cible` serait un self-send : arete reflexive refusee, donc un
  // security.hors-graphe parasite qui n'a rien a voir avec ce qu'on teste. On ne
  // s'envoie jamais a soi-meme (meme garde que cold-start-child / vision-child).
  if (cible === msg.slug) return;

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
