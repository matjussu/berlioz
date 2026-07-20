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
  }
});
