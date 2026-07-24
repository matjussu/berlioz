// INSTRUMENT MCP DU PONT - VECTEUR SUR SESSIONS REELLES.
//
// Les vecteurs a sec prouvent que le comparateur tranche juste sur des
// trajectoires enregistrees. Ils ne prouvent pas que l'instrument, branche sur
// une VRAIE session, voit ce qui s'y passe. C'est ce que fait ce fichier.
//
// LE VECTEUR EXIGE PAR L'ORDRE (sens rassurant) : un agent qui herite REELLEMENT
// ne doit JAMAIS pouvoir s'afficher isole. C'est le sens dangereux - un faux
// rouge se relit, un faux vert ne se rouvre jamais.
//
// TROIS ETATS. Le bras "herite" depend d'un decor : il faut que l'environnement
// charge des connecteurs ambiants. Absent, le vecteur le DIT (NON MESURE) avec
// la raison, et ne se peint pas en vert.
//
// Usage : node test-pont-instrument-e2e.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { garantirIsolationMcp } from "./src/mcp/isolation.mjs";
import { releverEtat, verdictIsolation, ambiants, ETAT, BORNES } from "./src/mcp/etat-reel.mjs";
import { ouvrirSession } from "./test/montage-sonde.mjs";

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

async function decorPresent() {
  try {
    const { mesurerModeles } = await import("./src/capabilities.mjs");
    const { lignes } = await mesurerModeles();
    return Array.isArray(lignes) && lignes.length > 0;
  } catch {
    return false;
  }
}

function dossier(nom, { isole }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `instrument-e2e-${nom}-`));
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(dir, "CLAUDE.md"), `# agent ${nom}\n`);
  if (isole) garantirIsolationMcp(dir);
  return dir;
}

/** Monte, mesure avec l'instrument REEL, ferme. Rend le verdict et la duree. */
async function mesurer(dir) {
  const s = await ouvrirSession(dir);
  if (!s.init) {
    await s.fermer();
    return { init: false };
  }
  const cliche = s.init.mcp_servers ?? [];
  const t0 = Date.now();
  const etapes = [];
  const v = await releverEtat({
    lire: () => s.stream.mcpServerStatus(),
    cliche,
    surEtape: (x) => etapes.push(x.etat),
  });
  const duree = Date.now() - t0;
  await s.fermer();
  return { init: true, cliche, verdict: v, duree, etapes };
}

if (!(await decorPresent())) {
  noteNonMesure("aucune session SDK montable (auth abonnement absente) : l'instrument n'a pas pu etre exerce");
  console.log(`\n${pass} OK, ${fail} FAIL, ${nonMesure.length} NON MESURE`);
  process.exit(0);
}

// ---------- Bras 1 : agent NON isole (il herite pour de bon) ----------
const dirHerite = dossier("herite", { isole: false });
const herite = await mesurer(dirHerite);
fs.rmSync(dirHerite, { recursive: true, force: true });

console.log(
  `\n[HERITE] init annoncait ${(herite.cliche ?? []).filter((s) => !s.name.startsWith("roster-bus")).length} ambiant(s) ; ` +
    `l'instrument conclut ${herite.verdict?.etat} en ${herite.duree} ms ` +
    `(etapes : ${herite.etapes?.join(" -> ")})`
);

if (!check(herite.init, "E0a: la session du bras herite a demarre")) process.exit(1);

const ambHerite =
  herite.verdict?.etat === ETAT.MESURE ? ambiants(herite.verdict.serveurs) : null;

if (!ambHerite || ambHerite.tous.length === 0) {
  noteNonMesure(
    `cet environnement ne charge aucun connecteur ambiant (verdict ${herite.verdict?.etat}` +
      `${herite.verdict?.raison ? `, ${herite.verdict.raison}` : ""}) : le SENS RASSURANT n'est pas exercable ici`
  );
} else {
  // ---- LE vecteur du sens rassurant, sur session reelle.
  const iso = verdictIsolation(herite.verdict);
  check(
    iso.isole === false,
    `E1: SENS RASSURANT - un agent qui herite ${ambHerite.tous.length} connecteurs ne peut PAS s'afficher isole (obtenu isole=${iso.isole})`
  );
  check(
    ambHerite.connectes.length > 0,
    `E1: et l'instrument voit des ambiants REELLEMENT connectes (obtenu ${ambHerite.connectes.length})`
  );
  // La preuve que le cliche mentait ce run-la n'est pas garantie (course), donc
  // on la RAPPORTE sans l'asserter : ce serait exiger que l'environnement se
  // trompe, ce qui n'est pas une propriete du code.
  const ambCliche = (herite.cliche ?? []).filter((s) => !s.name.startsWith("roster-bus"));
  console.log(
    `     (pour memoire : le cliche system/init en annoncait ${ambCliche.length}, ` +
      `l'instrument en mesure ${ambHerite.tous.length} dont ${ambHerite.connectes.length} connectes)`
  );
}

// ---------- Bras 2 : agent ISOLE (il n'herite de rien) ----------
const dirIsole = dossier("isole", { isole: true });
const isole = await mesurer(dirIsole);
fs.rmSync(dirIsole, { recursive: true, force: true });

console.log(
  `\n[ISOLE] l'instrument conclut ${isole.verdict?.etat} en ${isole.duree} ms ` +
    `(etapes : ${isole.etapes?.join(" -> ")})`
);

if (check(isole.init, "E0b: la session du bras isole a demarre")) {
  check(
    isole.verdict?.etat === ETAT.MESURE,
    `E2: l'instrument CONCLUT sur un agent isole (obtenu ${isole.verdict?.etat})`
  );
  const isoV = verdictIsolation(isole.verdict);
  check(isoV.isole === true, `E2: et il le declare isole (obtenu isole=${isoV.isole})`);
  check(
    (isole.verdict?.serveurs ?? []).some((s) => s.name === "roster-bus" && s.status === "connected"),
    "E2: roster-bus est present et connecte - la mesure ne porte pas sur une liste vide"
  );
  // Le prix du compromis, mesure : on n'AFFIRME pas avant le plancher.
  check(
    isole.duree >= BORNES.PLANCHER_MS,
    `E3: l'affirmation "isole" a bien attendu le plancher (${isole.duree} ms >= ${BORNES.PLANCHER_MS} ms)`
  );
  check(
    isole.etapes?.[0] === ETAT.EN_COURS,
    "E3: et l'attente a ete ANNONCEE des le premier releve (elle se voit, elle n'est pas un ecran vide)"
  );
}

console.log(`\n${pass} OK, ${fail} FAIL, ${nonMesure.length} NON MESURE`);
if (nonMesure.length) {
  console.log("NON MESURE (etat a part entiere, jamais compte vert) :");
  for (const n of nonMesure) console.log(`  - ${n}`);
}
process.exit(fail === 0 ? 0 : 1);
