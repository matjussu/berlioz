// Enfant de test pour CLEAR-REBOOT (Lot 0, commandes CC natives). Aucune session
// SDK, zero quota. Il reproduit le SEUL comportement dont clearAndReboot depend,
// MESURE le 26/08 (probe-clear) : injecter "/clear" dans l'entree STREAMEE est
// intercepte par le harnais claude_code -> une NOUVELLE system/init avec un
// session_id CHANGE. Le vrai agent-child forwarde deja cela en `type:"session"`
// (agent-child.mjs:967-969). Ce stub emet EXACTEMENT ce signal : sur reception
// d'un send "/clear", il emet un `type:"session"` avec un sid DIFFERENT ; sur
// tout autre send, rien de plus.
//
// Il CONSIGNE sur disque, DANS L'ORDRE, ce que le superviseur lui envoie
// (WORKSPACE/clear-<slug>.jsonl). Le vecteur lit ce journal pour juger que le
// reboot ne part QU'APRES le /clear (jamais avant la reinitialisation, sinon il
// serait efface avec le fil).

import fs from "node:fs";
import path from "node:path";

let journal = null;
let sid = null;
let n = 0;

function consigner(entree) {
  if (!journal) return;
  fs.appendFileSync(journal, JSON.stringify(entree) + "\n");
}

process.on("message", (msg) => {
  if (msg.type === "start") {
    journal = path.join(msg.workspaceDir, `clear-${msg.slug}.jsonl`);
    sid = "sid-0";
    consigner({ type: "start" });
    // session AVANT ready : entry.sessionId est pose avant que le statut passe
    // idle, donc clearAndReboot voit un sidBefore stable.
    process.send?.({ type: "session", sessionId: sid });
    process.send?.({ type: "ready" });
  } else if (msg.type === "send") {
    consigner({ type: "send", text: msg.text });
    if (msg.text === "/clear") {
      // Interception harnais simulee : le fil est vide, une session FRAICHE
      // demarre avec un session_id different.
      sid = `sid-${++n}`;
      process.send?.({ type: "session", sessionId: sid });
    }
  }
});
