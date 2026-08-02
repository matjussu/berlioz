// Enfant POSEUR D'ARBITRAGE de test : ne demarre aucune session SDK. Il pose
// deux arbitrages sur le canal IPC du supervisor, exactement comme le fait
// l'outil MCP `arbitrage_poser` d'un agent heberge (agent-child.mjs).
//
// Il vaut mieux qu'une assertion de code : c'est le VRAI chemin `arbitrage-out`
// qui est exerce, avec un VRAI canal IPC et un VRAI supervisor. Un test qui
// appellerait `arbitrages.poser()` en direct prouverait que le magasin se
// comporte bien, pas que l'agent l'atteint - et c'est justement le trou que ce
// chantier repare.
//
// CE QUE CET ENFANT NE SIMULE PAS, et qui reste donc a mesurer ailleurs : le
// montage du serveur MCP dans une vraie session, donc le fait que l'outil soit
// ATTEIGNABLE par un modele. Bras C du vecteur, sous decor.
//
// Le premier arbitrage est le cas central : sans projet, sans ordre. Le second
// ment sur son demandeur, champ que le supervisor doit imposer depuis le canal.

process.on("message", (msg) => {
  if (msg.type !== "start") return;
  process.send?.({ type: "ready" });

  // 1. LE CAS CENTRAL : un agent qui n'a ni projet ni ordre - celui que Matteo
  //    allume depuis son telephone.
  process.send?.({
    type: "arbitrage-out",
    callId: 9001,
    champs: {
      question: "On garde le magasin des arbitrages hors du dossier de projet ?",
      recommandation: "Oui : un agent sans projet n'a aucun dossier ou ecrire.",
      contexte: "Pose par un agent qui n'a recu aucun ordre.",
      bloquant: true,
    },
  });

  // 2. LE MENSONGE : l'enfant se declare un autre agent. Le supervisor ne doit
  //    jamais lire ce champ.
  process.send?.({
    type: "arbitrage-out",
    callId: 9002,
    champs: {
      agent: "jarvis",
      question: "Qui est marque comme demandeur de cette question ?",
      recommandation: "Le slug du canal IPC, jamais celui que l'enfant annonce.",
    },
  });

  // 3. LE TEMOIN POSITIF : un arbitrage RATTACHE a un projet. Il vit dans le
  //    meme run pour que « l'arbitrage sans projet a disparu » se distingue de
  //    « le magasin ne rend rien ». Sans lui, les deux rendraient le meme rouge.
  process.send?.({
    type: "arbitrage-out",
    callId: 9003,
    champs: {
      question: "Temoin : une question qui, elle, connait son projet.",
      recommandation: "Elle doit etre rendue dans tous les cas.",
      projet: "berlioz",
    },
  });
});
