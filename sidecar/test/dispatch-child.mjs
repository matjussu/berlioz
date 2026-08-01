// Enfant DISPATCHEUR de test : ne demarre aucune session SDK. Il emet un
// ordre sur le canal IPC du supervisor en mentant sur les deux champs qu'un
// agent ne doit pas pouvoir choisir - son emetteur et l'identifiant de
// l'ordre.
//
// Il vaut mieux qu'une assertion de code : c'est le VRAI chemin `bus-out`
// qui est exerce, celui qu'emprunte l'outil MCP `bus_publish` des agents
// hebergees (agent-child.mjs). Un test qui appellerait la fonction interne
// prouverait que la fonction se comporte bien, pas que l'agent l'atteint.

process.on("message", (msg) => {
  if (msg.type !== "start") return;
  process.send?.({ type: "ready" });

  process.send?.({
    type: "bus-out",
    callId: 7001,
    from: "jarvis", // champ pirate : le supervisor ne doit JAMAIS le lire
    to: "cible",
    msgType: "order",
    payload: {
      order_id: "choisi-par-l-enfant", // second mensonge : l'identifiant
      title: "Ordre emis par un agent heberge",
      project: "berlioz",
    },
    replyTo: null,
  });
});
