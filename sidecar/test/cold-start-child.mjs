// Enfant de test pour le COLD-START PAR MESSAGE : aucune session SDK.
//   - consigne start + chaque bus-in (from, type, texte) dans WORKSPACE/cs-<slug>.jsonl
//     -> c'est le temoin qu'un agent DEMARRE A FROID a bien CONSOMME le message.
//   - si mySlug === ROSTER_TEST_SENDER, publie au demarrage un `info` vers
//     ROSTER_TEST_PEER_TO (le VRAI chemin bus-out d'un agent) -> sert a declencher
//     le cold-start d'un pair arrete.
//   - envoie `idle` apres un bus-in (le superviseur flush la file).

import fs from "node:fs";
import path from "node:path";

let journal = null;
let mySlug = null;
let callId = 7000;
const sender = process.env.ROSTER_TEST_SENDER || null;
const peerTo = process.env.ROSTER_TEST_PEER_TO || null;

function log(e) {
  if (journal) fs.appendFileSync(journal, JSON.stringify(e) + "\n");
}

process.on("message", (msg) => {
  if (msg.type === "start") {
    mySlug = msg.slug ?? null;
    journal = path.join(msg.workspaceDir, `cs-${mySlug}.jsonl`);
    log({ type: "start", slug: mySlug });
    process.send?.({ type: "ready" });
    if (sender && mySlug === sender && peerTo) {
      process.send?.({
        type: "bus-out",
        callId: callId++,
        to: peerTo,
        msgType: "info",
        payload: { text: "reveille-toi" },
        replyTo: null,
      });
    }
  } else if (msg.type === "bus-in") {
    const lot = Array.isArray(msg.envelopes) ? msg.envelopes : [msg.envelope];
    for (const e of lot) log({ type: "bus-in", from: e?.from, etype: e?.type, text: e?.payload?.text ?? null });
    process.send?.({ type: "idle" });
  } else if (msg.type === "bus-result") {
    log({ type: "bus-result", ok: msg.ok, error: msg.error ?? null });
  }
});
