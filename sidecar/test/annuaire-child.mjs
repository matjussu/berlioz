// Enfant de test pour l'ANNUAIRE SCOPE (C2) : ne demarre aucune session SDK. Au
// `start`, il ECRIT le tableau `peers` que le superviseur lui a transmis dans
// <ROSTER_TEST_PEERS_DIR>/<slug>.json, pour que le vecteur verifie que la liste
// est bien SCOPEE (les voisins du graphe, avec role) et non "tous les agents".
//
// Il vaut mieux qu'une assertion de code : c'est le VRAI message `start` du
// superviseur qu'on observe, celui qui alimente l'annuaire injecte au prompt.

import fs from "node:fs";
import path from "node:path";

const dir = process.env.ROSTER_TEST_PEERS_DIR;

process.on("message", (msg) => {
  if (msg.type !== "start") return;
  process.send?.({ type: "ready" });
  if (dir) {
    try {
      fs.writeFileSync(path.join(dir, `${msg.slug}.json`), JSON.stringify(msg.peers ?? []));
    } catch {
      /* le vecteur detectera le fichier absent */
    }
  }
});
