// Enfant de test pour l'ETAT CONSOMME du bus : aucune session SDK.
//   - consigne chaque bus-in (from, id, texte) dans WORKSPACE/cons-<slug>.jsonl.
//   - CONSOMME normalement : apres un bus-in, envoie `idle` (fin de tour) -> le
//     superviseur acke les enveloppes de ce tour.
//   - ROSTER_TEST_NO_IDLE=1 : n'envoie JAMAIS `idle` apres un bus-in -> reste
//     WORKING, le tour ne finit pas, RIEN n'est acke (simulateur de crash/reset
//     mid-tour, avant consommation).

import fs from "node:fs";
import path from "node:path";

const noIdle = process.env.ROSTER_TEST_NO_IDLE === "1";
let journal = null;
let mySlug = null;

function log(e) {
  if (journal) fs.appendFileSync(journal, JSON.stringify(e) + "\n");
}

process.on("message", (msg) => {
  if (msg.type === "start") {
    mySlug = msg.slug ?? null;
    journal = path.join(msg.workspaceDir, `cons-${mySlug}.jsonl`);
    log({ type: "start", slug: mySlug });
    process.send?.({ type: "ready" });
  } else if (msg.type === "bus-in") {
    const lot = Array.isArray(msg.envelopes) ? msg.envelopes : [msg.envelope];
    for (const e of lot) log({ type: "bus-in", from: e?.from, id: e?.id, text: e?.payload?.text ?? null });
    if (!noIdle) process.send?.({ type: "idle" });
  }
});
