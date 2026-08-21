// Enfant de test pour la REINJECTION D'ANNUAIRE AU REVEIL (C2b) : aucune session
// SDK, zero quota. Il fait deux choses de plus que dodo-child :
//   1. il reste vivant apres `ready` (compte comme eveille, occupe un slot) ;
//   2. il CONSIGNE sur disque tout ce que le superviseur lui envoie - les `peers`
//      recus au `start`, le texte des tours `send` (c'est par la qu'arrive la
//      reinjection), et les enveloppes `bus-in` (c'est ce qui prouve qu'il s'est
//      bien REVEILLE). Le vecteur lit ce journal pour juger.
//
// Le journal vit dans WORKSPACE/reveil-<slug>.jsonl (workspaceDir + slug arrivent
// dans le message `start`), en append : un reveil ajoute des lignes, il n'efface
// pas la trace du demarrage precedent.

import fs from "node:fs";
import path from "node:path";

let journal = null; // chemin du journal, connu des le `start`

function consigner(entree) {
  if (!journal) return;
  fs.appendFileSync(journal, JSON.stringify(entree) + "\n");
}

process.on("message", (msg) => {
  if (msg.type === "start") {
    journal = path.join(msg.workspaceDir, `reveil-${msg.slug}.jsonl`);
    consigner({ type: "start", peers: (msg.peers ?? []).map((p) => p.slug) });
    process.send?.({ type: "ready" });
  } else if (msg.type === "send") {
    consigner({ type: "send", text: msg.text });
  } else if (msg.type === "bus-in") {
    const lot = Array.isArray(msg.envelopes) ? msg.envelopes : [msg.envelope];
    consigner({ type: "bus-in", from: lot.map((e) => e?.from) });
  }
});
