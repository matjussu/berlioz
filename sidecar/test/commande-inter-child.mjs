// Enfant de test pour les COMMANDES INTER-AGENTS. Ne demarre AUCUNE session SDK.
// Deux comportements, selon l'environnement et les messages recus :
//
//  - EMETTEUR : au demarrage, si ROSTER_TEST_PEER_TO est pose et != son propre
//    slug, il emet un bus-out `info` vers ce pair, payload.text = ROSTER_TEST_SEND_TEXT
//    (la commande a tester), sur le VRAI chemin IPC `bus-out` - celui de l'outil
//    MCP bus_publish d'un agent heberge. Il vaut mieux qu'une assertion de code :
//    on prouve que le message ATTEINT la garde d'interception, pas juste que la
//    fonction se comporte bien.
//
//  - CIBLE : quand le superviseur lui envoie {type:"send", text} (dispatch brut
//    d'une commande autorisee), il simule un tour dont la sortie arrive en message
//    assistant COMPLET, ZERO text_delta - exactement la forme mesuree des built-in
//    synthetiques (/context, /model) en Phase 0. capturerTour resout alors "OUT:<texte>".

const cible = process.env.ROSTER_TEST_PEER_TO || "";
const sendText = process.env.ROSTER_TEST_SEND_TEXT || "/context";

process.on("message", (msg) => {
  if (msg.type === "start") {
    process.send?.({ type: "ready" });
    // Self-send interdit (arete reflexive) : la cible ne s'envoie pas a elle-meme.
    if (cible && cible !== msg.slug) {
      process.send?.({
        type: "bus-out",
        callId: 7301,
        from: "usurpe", // champ pirate : le superviseur impose le vrai from (slug)
        to: cible,
        msgType: "info",
        payload: { text: sendText },
        replyTo: null,
      });
    }
    return;
  }
  if (msg.type === "send") {
    // Tour SIMULE : la sortie arrive en assistant COMPLET (0 delta), comme un
    // built-in synthetique. capturerTour (etendu) doit la capter.
    const texte = String(msg.text ?? "");
    process.send?.({
      type: "stream",
      payload: { type: "assistant", message: { content: [{ type: "text", text: `OUT:${texte}` }] } },
    });
    process.send?.({ type: "stream", payload: { type: "result", subtype: "success" } });
    return;
  }
});
