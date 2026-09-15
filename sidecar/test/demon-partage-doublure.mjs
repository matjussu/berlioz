#!/usr/bin/env node
// DOUBLURE DE DEMON PARTAGE (qmd http, pont mcp-proxy) pour
// sidecar/test-demons-partages.mjs. Le superviseur la lance a la place du vrai
// binaire (ROSTER_QMD_BIN, ROSTER_MCP_PROXY_BIN) : aucun index qmd, aucun vault
// lu, et un comportement choisi par le test.
//
// Deux modes, par DEMON_DOUBLURE_MODE :
//   ecoute        un demon sain : il ecoute sur le --port recu et reste en vie ;
//   sans-liaison  un demon qui ne tient PAS son port : il reste en vie sans
//                 jamais ecouter. C'est ce qui rend « port etranger » decidable
//                 sans dependre d'une fenetre de temps : un vrai qmd sort en
//                 680 ms sur un port pris, celui-ci reste la.
//
// Les deux binaires qu'elle remplace recoivent `--port N` : c'est le seul argument lu.
import fs from "node:fs";
import net from "node:net";

const i = process.argv.indexOf("--port");
const port = Number(process.argv[i + 1]);
const mode = process.env.DEMON_DOUBLURE_MODE || "ecoute";
const journal = process.env.DEMON_DOUBLURE_JOURNAL;
const noter = (ligne) => {
  if (journal) fs.appendFileSync(journal, `${process.pid} ${ligne}\n`);
};

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, () => {
    noter(sig);
    process.exit(0);
  });
}

if (mode === "ecoute") {
  net.createServer((sock) => sock.destroy()).listen(port, "127.0.0.1", () => noter(`ecoute ${port}`));
} else {
  noter(`sans-liaison ${port}`);
}
setInterval(() => {}, 1 << 30);
