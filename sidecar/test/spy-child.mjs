// Enfant ESPION de test : ne demarre AUCUNE session SDK. Il journalise les
// messages IPC recus du supervisor, ce qui permet de compter les tours
// declenches sans consommer de quota.

import fs from "node:fs";

const LOG = process.env.ROSTER_SPY_LOG;

process.on("message", (msg) => {
  if (LOG) fs.appendFileSync(LOG, JSON.stringify(msg) + "\n");
  if (msg.type === "start") {
    process.send?.({ type: "ready" });
    process.send?.({ type: "session", sessionId: "spy-session" });
  } else if (msg.type === "bus-in") {
    // Depuis la consommation-a-la-fin-du-tour (22/08) : recevoir un tour et NE
    // JAMAIS idle = un agent qui ne finit pas = message NON consomme (donc non
    // acke, re-livrable). Un espion qui modelise un agent qui TRAITE doit donc
    // signaler la fin de tour, sinon le curseur n'avance jamais.
    process.send?.({ type: "idle" });
  }
});
