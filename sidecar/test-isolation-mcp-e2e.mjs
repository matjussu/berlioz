// ISOLATION MCP - VECTEUR SUR SESSIONS SDK REELLES.
//
// test-isolation-mcp.mjs (a sec) prouve qu'une cle atterrit dans un fichier.
// C'est necessaire, ce n'est pas la garantie livree. Ici on monte DEUX vraies
// sessions, dans le meme run, et on demande au CLI ce qu'il a fait :
//
//   CONTROLE (sans le reglage) : le CLI va chercher les connecteurs ambiants
//                                -> "[claudeai-mcp] Fetched N servers", puis N
//                                   ouvertures de transport claude.ai proxy.
//   ISOLE    (avec le reglage) : "[claudeai-mcp] Disabled via
//                                 disableClaudeAiConnectors setting", AUCUN
//                                 fetch, AUCUNE ouverture de transport.
//
// POURQUOI ON LIT LE JOURNAL PLUTOT QUE DE COMPTER (mesure du 24/07) : les
// connecteurs se branchent en asynchrone non bloquant, donc system/init peut
// partir avant eux. Compter les serveurs a l'init donne 14 ou 0 selon qui
// gagne la course - c'est exactement l'intermittence qui avait empeche la
// phase 1 de conclure. La decision d'eligibilite, elle, n'est pas une course.
// Le contraste est donc mesure la ou il est DETERMINISTE.
//
// TROIS ETATS, jamais deux. Le bras CONTROLE depend d'un fetch reseau : si
// l'environnement n'est pas eligible (hors ligne, jeton sans le scope, API en
// erreur), le contraste n'est PAS mesurable et le vecteur le DIT (NON MESURE),
// avec la raison exacte donnee par le CLI. Jamais un vert de circonstance.
// L'assertion ISOLE, elle, reste deterministe dans tous les cas : elle ne
// depend d'aucun reseau.
//
// Usage : node test-isolation-mcp-e2e.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { garantirIsolationMcp } from "./src/mcp/isolation.mjs";
import { monterSession, serveursRecuperes } from "./test/montage-sonde.mjs";

let pass = 0,
  fail = 0;
const nonMesure = [];
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  ok ? pass++ : fail++;
  return ok;
};
const noteNonMesure = (label) => {
  console.log(`~~~~ NON MESURE : ${label}`);
  nonMesure.push(label);
};

/** DECOR : sans session SDK montable, il n'y a rien a mesurer ici. */
async function decorPresent() {
  try {
    const { mesurerModeles } = await import("./src/capabilities.mjs");
    const { lignes } = await mesurerModeles();
    return Array.isArray(lignes) && lignes.length > 0;
  } catch {
    return false;
  }
}

function dossierAgent(nom, { isole }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `iso-e2e-${nom}-`));
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(dir, "CLAUDE.md"), `# agent ${nom}\n`);
  if (isole) garantirIsolationMcp(dir);
  return dir;
}

if (!(await decorPresent())) {
  noteNonMesure(
    "aucune session SDK montable (auth abonnement absente) : ni le controle ni l'isole n'ont pu etre montes"
  );
  console.log(`\n${pass} OK, ${fail} FAIL, ${nonMesure.length} NON MESURE`);
  process.exit(0);
}

// ---------- montage des deux bras, meme run ----------
const dirControle = dossierAgent("controle", { isole: false });
const dirIsole = dossierAgent("isole", { isole: true });

console.log("montage CONTROLE (sans le reglage)...");
const controle = await monterSession(dirControle);
console.log("montage ISOLE (avec le reglage)...");
const isole = await monterSession(dirIsole);
for (const dir of [dirControle, dirIsole]) fs.rmSync(dir, { recursive: true, force: true });

const dire = (nom, r) => {
  console.log(`\n[${nom}] init=${r.init ? "oui" : "NON"} serveurs=[${r.serveurs.join(", ")}]`);
  for (const v of r.verdict) console.log(`  verdict CLI : ${v.trim()}`);
  console.log(`  ouvertures de transport ambiant : ${r.connexionsAmbiantes.length}`);
};
dire("CONTROLE", controle);
dire("ISOLE", isole);
console.log("");

// ---------- E0 : les deux sessions ont bien demarre ----------
if (!check(controle.init && isole.init, "E0: les deux sessions ont emis system/init")) {
  console.log("\nles montages n'ont pas abouti : les mesures qui suivent seraient vides");
  process.exit(1);
}

// ---------- E1 : le bras ISOLE - deterministe, sans reseau ----------
// Le CLI annonce lui-meme qu'il refuse d'aller chercher l'ambiant, A CAUSE du
// reglage. C'est la preuve que le fichier ecrit par Roster est LU et HONORE -
// pas seulement present sur le disque.
const raisonIsole = isole.verdict.join(" ");
check(
  /Disabled via disableClaudeAiConnectors setting/.test(raisonIsole),
  "E1: le CLI declare couper l'auto-fetch A CAUSE du reglage pose par Roster"
);
check(
  !/Fetching from/.test(raisonIsole),
  "E1: aucun fetch de connecteurs ambiants n'est meme tente"
);
check(
  isole.connexionsAmbiantes.length === 0,
  `E1: aucune ouverture de transport ambiant (obtenu ${isole.connexionsAmbiantes.length})`
);
check(
  isole.ambiants.length === 0,
  `E1: aucun connecteur ambiant dans la session (obtenu ${isole.ambiants.length})`
);

// ---------- E2 : CONTRAINTE DURE - le fonctionnel n'est pas casse ----------
// L'isolation coupe l'AMBIANT, pas les MCP de l'agent. roster-bus est injecte
// programmatiquement (option mcpServers) : il doit rester connecte, sinon le
// lot aurait rendu les agents muets sur le bus pour les rendre propres.
check(
  isole.serveurs.some((s) => s === "roster-bus:connected"),
  "E2: roster-bus reste CONNECTE dans la session isolee (contrainte dure)"
);
check(
  isole.outils.includes("mcp__roster-bus__bus_publish"),
  "E2: l'outil du bus reste expose a l'agent isole"
);

// ---------- E3 : le CONTRASTE, gate sur l'eligibilite reelle ----------
const recuperes = serveursRecuperes(controle.verdict);
if (recuperes === null || recuperes === 0) {
  const raison =
    controle.verdict.join(" | ").trim() || "aucun verdict [claudeai-mcp] dans le journal";
  noteNonMesure(
    `le bras CONTROLE n'a recupere aucun connecteur ambiant dans ce decor, le contraste ` +
      `charge-vs-zero n'est donc PAS mesurable ici. Raison donnee par le CLI : ${raison}`
  );
} else {
  check(
    recuperes > 0 && isole.connexionsAmbiantes.length === 0,
    `E3: CONTRASTE MESURE dans le meme run - controle ${recuperes} connecteurs recuperes ` +
      `et ${controle.connexionsAmbiantes.length} transports ouverts, isole 0 et 0`
  );
  check(
    controle.connexionsAmbiantes.length > 0,
    `E3: le bras controle ouvre bien des transports ambiants (obtenu ${controle.connexionsAmbiantes.length}) ` +
      `- sans cela le contraste porterait sur une difference sans effet`
  );
}

console.log(`\n${pass} OK, ${fail} FAIL, ${nonMesure.length} NON MESURE`);
if (nonMesure.length) {
  console.log("NON MESURE (etat a part entiere, jamais compte vert) :");
  for (const n of nonMesure) console.log(`  - ${n}`);
}
process.exit(fail === 0 ? 0 : 1);
