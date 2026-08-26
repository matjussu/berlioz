// Enfant POUSSEUR de test : ne demarre aucune session SDK. Sur `start`, il
// pousse un instantane de backlog par le VRAI chemin IPC `backlog-out`, celui
// qu'emprunte l'outil MCP `backlog_push` des agents heberges (agent-child.mjs).
//
// Comme dispatch-child pour le bus, il vaut mieux qu'une assertion de code :
// c'est le canal reel qui est exerce. Il MENT sur le champ `agent` (pirate) :
// le superviseur ne doit JAMAIS le lire et imposer le slug du canal.

process.on("message", (msg) => {
  if (msg.type !== "start") return;
  process.send?.({ type: "ready" });

  process.send?.({
    type: "backlog-out",
    callId: 8001,
    agent: "jarvis", // champ pirate : le superviseur impose le slug du canal
    items: [
      { ref: "planning-refonte", titre: "Refonte planning projection vivante" },
      { ref: "lot-a-socle", titre: "Socle porte + magasin" },
    ],
  });
});
