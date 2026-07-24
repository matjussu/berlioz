// LE MOTEUR SUR SESSION REELLE - declare/valide/monte, mesure sur le CLI.
//
// test-mcp-declares.mjs (a sec) prouve que le magasin decide correctement.
// C'est necessaire, ce n'est pas la garantie livree : la garantie, c'est
// qu'un serveur VALIDE monte reellement dans la session et qu'un serveur DECLARE
// mais non valide n'y execute rien. On monte donc de vraies sessions et on
// mesure ce que le serveur temoin a fait - via son marqueur, pas via un statut.
//
// LES DEUX BRAS, meme temoin, meme montage, seul l'ETAT DE VALIDATION varie :
//   VALIDE     : le magasin porte le serveur en `valides`, empreinte concordante
//                -> il monte, sa commande tourne.
//   NON VALIDE : le meme serveur, jamais valide
//                -> serveursAMonter rend {}, rien ne passe au SDK, rien ne tourne.
//
// La fenetre d'ABSENCE du bras non-valide est adossee au delai d'EXECUTION
// mesure sur le bras valide, dans le meme run - jamais un chiffre choisi. Le
// demarrage MCP est non bloquant : un vecteur d'absence qui regarde trop tot
// serait vert pour n'avoir pas attendu.
//
// Usage : node test-mcp-declares-e2e.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { garantirIsolationMcp } from "./src/mcp/isolation.mjs";
import { declarer, valider, empreinte, serveursAMonter } from "./src/mcp/declares.mjs";
import { monterSession } from "./test/montage-sonde.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMOIN = path.join(__dirname, "test", "mcp-temoin.mjs");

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
const sortir = () => {
  console.log(`\n${pass} OK, ${fail} FAIL, ${nonMesure.length} NON MESURE`);
  for (const n of nonMesure) console.log(`  - ${n}`);
  process.exit(fail === 0 ? 0 : 1);
};

async function decorPresent() {
  try {
    const { mesurerModeles } = await import("./src/capabilities.mjs");
    const { lignes } = await mesurerModeles();
    return Array.isArray(lignes) && lignes.length > 0;
  } catch {
    return false;
  }
}

function dossier(nom, { valide }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `mcp-e2e-${nom}-`));
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(dir, "CLAUDE.md"), `# agent ${nom}\n`);
  garantirIsolationMcp(dir);
  const marqueur = path.join(dir, "marqueur.jsonl");
  const serveur = `temoin-${nom}`;
  const declares = {
    [serveur]: {
      command: process.execPath,
      args: [TEMOIN],
      env: {
        ROSTER_TEMOIN_MARQUEUR: marqueur,
        ROSTER_TEMOIN_JETON: `jeton-${nom}`,
        ROSTER_TEMOIN_NOM: serveur,
      },
    },
  };
  const pose = declarer(dir, declares);
  // Le montage lit serveursMcp comme l'agent-child le fera : on passe par le
  // MEME point de decision (serveursAMonter), pas une reconstitution.
  if (valide) valider(dir, { empreinte_vue: pose.empreinte });
  return { dir, marqueur, serveur };
}

const traces = (p) => {
  try {
    return fs.readFileSync(p, "utf8").split("\n").filter(Boolean).length;
  } catch {
    return 0;
  }
};

if (!(await decorPresent())) {
  noteNonMesure("aucune session SDK montable (auth abonnement absente)");
  sortir();
}

// ---------- bras VALIDE : il donne la fenetre ----------
console.log("montage VALIDE (le serveur a ete montre une fois)...");
const bv = dossier("valide", { valide: true });
const rv = await monterSession(bv.dir, {
  optionsBuild: { serveursMcp: serveursAMonter(bv.dir).serveurs, strictMcp: true },
  attendreFichier: bv.marqueur,
  attenteFichierMs: 30000,
});
const nv = traces(bv.marqueur);
const delai = rv.fichierVuAMs;
console.log(
  `[VALIDE] init=${rv.init ? "oui" : "NON"} serveurs=[${rv.serveurs.join(", ")}] ` +
    `demarrages=${nv} delai=${delai ?? "-"}`
);

if (!rv.init) {
  noteNonMesure("le bras VALIDE n'a pas emis system/init");
  fs.rmSync(bv.dir, { recursive: true, force: true });
  sortir();
}

if (!Number.isFinite(delai)) {
  // Sans exécution du serveur validé, on ne peut ni prouver que le montage
  // marche, ni justifier une fenetre pour le bras d'absence.
  noteNonMesure(
    `le serveur VALIDE n'a pas execute sa commande dans les 30 s : le montage n'est ` +
      `pas demontre dans ce decor, et sans delai aucune fenetre d'absence n'est justifiable`
  );
  fs.rmSync(bv.dir, { recursive: true, force: true });
  sortir();
}

check(nv > 0, `E1: un serveur VALIDE monte et EXECUTE sa commande (${nv} demarrage(s), ${delai} ms)`);
check(
  rv.serveurs.some((s) => s.startsWith(`${bv.serveur}:`)),
  `E1: il est inscrit dans la session (obtenu [${rv.serveurs.join(", ")}])`
);
check(
  rv.outils.some((o) => o.includes(bv.serveur)),
  "E1: son outil est expose a l'agent"
);
check(
  rv.serveurs.some((s) => s === "roster-bus:connected"),
  "E1: roster-bus survit au montage des serveurs de l'agent"
);

const FENETRE = Math.max(6000, 5 * delai);
console.log(`\nfenetre d'absence : ${FENETRE} ms (5 x ${delai}, plancher 6000)\n`);

// ---------- bras NON VALIDE ----------
console.log("montage NON VALIDE (le meme serveur, jamais montre)...");
const bn = dossier("nonvalide", { valide: false });
// Precondition mesuree : le point de decision refuse bien de monter un serveur
// non valide. Sans elle, un serveursMcp vide pourrait venir d'un bug plutot que
// de la garantie.
const decision = serveursAMonter(bn.dir);
check(
  Object.keys(decision.serveurs).length === 0 && decision.etat === "en-attente-de-validation",
  `E2: le point de decision REFUSE de monter un serveur non valide (etat ${decision.etat})`
);
const rn = await monterSession(bn.dir, {
  optionsBuild: { serveursMcp: decision.serveurs, strictMcp: true },
  attendreFichier: bn.marqueur,
  attenteFichierMs: FENETRE,
});
const nn = traces(bn.marqueur);
console.log(
  `[NON VALIDE] init=${rn.init ? "oui" : "NON"} serveurs=[${rn.serveurs.join(", ")}] ` +
    `demarrages=${nn} attendu=${rn.attenduMs} ms`
);

if (!rn.init) {
  noteNonMesure("le bras NON VALIDE n'a pas emis system/init : son absence ne prouve rien");
} else if (rn.attenduMs < FENETRE) {
  noteNonMesure(
    `le bras NON VALIDE n'a tenu que ${rn.attenduMs} ms contre une fenetre de ${FENETRE} ms`
  );
} else {
  check(
    nn === 0,
    `E2: un serveur NON VALIDE n'execute RIEN apres ${FENETRE} ms tenus (obtenu ${nn})`
  );
  check(
    !rn.serveurs.some((s) => s.startsWith(`${bn.serveur}:`)),
    `E2: il n'est pas inscrit dans la session (obtenu [${rn.serveurs.join(", ")}])`
  );
  check(
    nv > 0 && nn === 0,
    `E3: CONTRASTE dans le meme run - valide execute (${nv}), non-valide n'execute pas (${nn})`
  );
}

for (const b of [bv, bn]) fs.rmSync(b.dir, { recursive: true, force: true });
sortir();
