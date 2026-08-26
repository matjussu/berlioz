// Enfant de test pour le RETRAIT AU /clear (Lot B). Aucune session SDK.
//
// Sur `start`, il : (1) annonce sa session initiale (sid-0), (2) devient pret,
// (3) pousse un instantane de backlog par la porte `backlog-out`, (4) etablit un
// plan observe en emettant un TodoWrite dans le flux SDK (le passe-plat
// `stream`, agent-child.mjs:1021 -> applyMessage).
//
// Sur `send "SIMULER_CLEAR"`, il emet un `type:"session"` avec un sid DIFFERENT.
// C'est EXACTEMENT le signal qu'un /clear produit (probe-clear 26/08 : nouvelle
// system/init, session_id change), quelle qu'en soit la source - primitive,
// palette, Telegram, ou /clear tape dans le terminal de l'agent. Le marqueur est
// neutre a dessein : ce vecteur juge que le handler reagit au CHANGEMENT DE SID
// lui-meme, pas a l'evenement agent.clear-reboot de la primitive.

let sid = null;
let n = 0;

const ITEMS = [
  { ref: "c1", titre: "Chantier 1" },
  { ref: "c2", titre: "Chantier 2" },
];

process.on("message", (msg) => {
  if (msg.type === "start") {
    sid = "sid-0";
    process.send?.({ type: "session", sessionId: sid });
    process.send?.({ type: "ready" });
    process.send?.({ type: "backlog-out", callId: 9001, items: ITEMS });
    // Etablit un plan observe (TodoWrite direct de l'agent, pas d'un sous-agent).
    process.send?.({
      type: "stream",
      payload: {
        type: "assistant",
        message: {
          content: [
            {
              type: "tool_use",
              id: "todo-1",
              name: "TodoWrite",
              input: {
                todos: [
                  { content: "Etape 1", status: "completed", activeForm: "Etape 1 faite" },
                  { content: "Etape 2", status: "in_progress", activeForm: "En cours d'etape 2" },
                ],
              },
            },
          ],
        },
      },
    });
  } else if (msg.type === "send") {
    if (msg.text === "SIMULER_CLEAR") {
      sid = `sid-${++n}`;
      process.send?.({ type: "session", sessionId: sid });
    }
  }
});
