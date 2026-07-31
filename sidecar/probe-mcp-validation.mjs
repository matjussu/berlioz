// Mesure a sec des DEUX questions de Jarvis sur la validation MCP.
// Q1 : empreinte changee depuis la validation -> BLOQUE, ou seulement signale ?
// Q2 : la validation porte sur ce qui VA monter, ou sur ce qui a DEJA monte ?
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  lire,
  declarer,
  valider,
  serveursAMonter,
  empreinte,
  ETAT,
} from "./src/mcp/declares.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mesure-mcp-"));
const dit = (t, v) => console.log(`\n### ${t}\n${JSON.stringify(v, null, 2)}`);

const DECL = {
  "serveur-a": { command: "node", args: ["a.mjs"], env: { JETON: "secret-abc" } },
  "serveur-b": { command: "npx", args: ["-y", "truc"] },
};

const pose = declarer(dir, DECL);
dit("1. apres declarer (import)", { empreinte: pose.empreinte });
dit("1bis. serveursAMonter juste apres declaration", serveursAMonter(dir));

const v = valider(dir, { empreinte_vue: pose.empreinte, maintenant: "2026-07-31T08:00:00Z" });
dit("2. valider avec l'empreinte montree", v);
dit("2bis. serveursAMonter apres validation", {
  ...serveursAMonter(dir),
  serveurs: Object.keys(serveursAMonter(dir).serveurs),
});

// Q1 : la declaration change APRES la validation (re-import, edition a la main).
const brut = JSON.parse(fs.readFileSync(path.join(dir, "mcp.json"), "utf8"));
brut.declares["serveur-a"].args = ["autre-chose.mjs"];
fs.writeFileSync(path.join(dir, "mcp.json"), JSON.stringify(brut, null, 2));
const apres = serveursAMonter(dir);
dit("3. Q1 - declaration modifiee apres validation", {
  etat: apres.etat,
  raison: apres.raison,
  serveurs_qui_montent: Object.keys(apres.serveurs),
  valides_encore_au_fichier: lire(dir).valides,
});

// Q1bis : ajout d'un serveur (le cas du re-import qui en ajoute un).
const brut2 = JSON.parse(fs.readFileSync(path.join(dir, "mcp.json"), "utf8"));
brut2.declares["serveur-c"] = { command: "sh", args: ["-c", "echo"] };
fs.writeFileSync(path.join(dir, "mcp.json"), JSON.stringify(brut2, null, 2));
const apres2 = serveursAMonter(dir);
dit("3bis. Q1 - un serveur AJOUTE apres validation", {
  etat: apres2.etat,
  serveurs_qui_montent: Object.keys(apres2.serveurs),
});

// Q2 : validation d'un ensemble vide, et validation avec une empreinte perimee.
dit("4. valider en citant une empreinte perimee (ecran affiche il y a 10 min)",
  valider(dir, { empreinte_vue: pose.empreinte }));

const vide = fs.mkdtempSync(path.join(os.tmpdir(), "mesure-mcp-vide-"));
dit("5. empreinte d'un ensemble vide", { empreinte: empreinte({}) });
dit("5bis. valider un agent sans rien de declare", valider(vide, { empreinte_vue: null }));
dit("5ter. serveursAMonter sans rien de declare", serveursAMonter(vide));

// Q2bis : valider SANS citer d'empreinte (appelant qui omet le parametre).
const d2 = fs.mkdtempSync(path.join(os.tmpdir(), "mesure-mcp-omission-"));
declarer(d2, DECL);
dit("6. valider SANS citer d'empreinte (empreinte_vue absente)",
  valider(d2, { empreinte_vue: null }));

console.log("\nETAT enum:", JSON.stringify(ETAT));
