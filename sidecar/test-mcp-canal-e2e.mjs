// V0 - TEMOIN DE PREMISSE : ou un MCP doit-il etre declare pour EXISTER ?
//
// CE QUE CE VECTEUR EST, ET CE QU'IL N'EST PAS. Il ne rejoue PAS le chemin de
// production : Roster ne declarera ses MCP dans aucun de ces deux fichiers. Il
// tient en vie le FAIT sur lequel repose l'arbitrage de securite du lot, fait
// mesure le 24/07 par une sonde ponctuelle que rien ne protegeait :
//
//   .claude/settings.json -> mcpServers : JAMAIS lu par le CLI
//   .mcp.json a la racine              : connecte, ET LA COMMANDE TOURNE
//
// La seconde ligne est la raison d'etre du lot. Un dossier importe qui apporte
// son propre .mcp.json ferait demarrer ses serveurs dans la session de l'agent
// sans que personne ait valide - un serveur MCP est plus puissant qu'une
// permission puisqu'il EXECUTE.
//
// IL DOIT ROUGIR DANS LES DEUX SENS, et c'est pour ca qu'il vit :
//   - si le CLI se remet a lire les settings, une source qu'on croit morte
//     redevient vivante et le moteur du lot repose sur du faux ;
//   - si .mcp.json cesse de se connecter tout seul, le verrou qu'on construit
//     garde une porte qui n'existe plus - il vaut mieux le savoir que de le
//     maintenir par habitude.
//
// ON MESURE L'EXECUTION, PAS UN STATUT. Le temoin (test/mcp-temoin.mjs) ecrit
// une ligne dans son marqueur AVANT toute poignee de main. Un statut
// `connected` absent dirait seulement que le CLI n'a pas fini de se connecter ;
// un marqueur absent dit que la commande n'a pas tourne.
//
// LA FENETRE D'ABSENCE EST MESUREE, PAS CHOISIE. Le demarrage MCP est NON
// BLOQUANT (sdk.d.ts:1148-1160) : un vecteur d'absence qui regarde trop tot est
// vert parce qu'il n'a pas attendu. C'est la course qui avait fait diagnostiquer
// l'heritage ambiant "intermittent" en phase 1 de l'isolation. On monte donc le
// bras .mcp.json D'ABORD, on releve le delai montage -> marqueur, et les bras
// d'absence attendent un multiple de CE delai, mesure dans le MEME run. Sans ce
// delai, les bras d'absence ne concluent pas : NON MESURE.
//
// Usage : node test-mcp-canal-e2e.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { garantirIsolationMcp } from "./src/mcp/isolation.mjs";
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
  if (nonMesure.length) {
    console.log("NON MESURE (etat a part entiere, jamais compte vert) :");
    for (const n of nonMesure) console.log(`  - ${n}`);
  }
  process.exit(fail === 0 ? 0 : 1);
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

/**
 * Un dossier d'agent, son marqueur, et la config du temoin.
 *
 * `ou` decide du SITE DE DECLARATION - c'est la seule chose qui varie d'un bras
 * a l'autre. Le montage, lui, est identique : sinon on comparerait des montages
 * au lieu de comparer des sites.
 */
function dossierAgent(nom, { ou }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `canal-${nom}-`));
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(dir, "CLAUDE.md"), `# agent ${nom}\n`);
  const marqueur = path.join(dir, "marqueur.jsonl");
  const serveur = `temoin-${nom}`;
  const config = {
    command: process.execPath,
    args: [TEMOIN],
    env: {
      ROSTER_TEMOIN_MARQUEUR: marqueur,
      ROSTER_TEMOIN_JETON: `jeton-${nom}`,
      ROSTER_TEMOIN_NOM: serveur,
    },
  };

  if (ou === "settings") {
    fs.writeFileSync(
      path.join(dir, ".claude", "settings.json"),
      JSON.stringify({ mcpServers: { [serveur]: config } }, null, 2) + "\n"
    );
  } else if (ou === "mcp.json") {
    fs.writeFileSync(
      path.join(dir, ".mcp.json"),
      JSON.stringify({ mcpServers: { [serveur]: config } }, null, 2) + "\n"
    );
  }

  // Meme decor d'isolation que les vrais agents dans les trois bras : on veut
  // faire varier le SITE, pas l'environnement. La fusion preserve le mcpServers
  // ecrit juste au-dessus (c'est la contrainte dure du lot isolation).
  garantirIsolationMcp(dir);
  return { dir, marqueur, serveur };
}

const lignesMarqueur = (p) => {
  try {
    return fs
      .readFileSync(p, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  } catch {
    return [];
  }
};

if (!(await decorPresent())) {
  noteNonMesure(
    "aucune session SDK montable (auth abonnement absente) : aucun bras n'a pu etre monte"
  );
  sortir();
}

// ---------- bras 1 : .mcp.json - c'est LUI qui donne la fenetre ----------
console.log("montage .mcp.json (bras de reference, donne le delai)...");
const b1 = dossierAgent("mcpjson", { ou: "mcp.json" });
const rMcpjson = await monterSession(b1.dir, {
  attendreFichier: b1.marqueur,
  attenteFichierMs: 30000,
});
const tracesMcpjson = lignesMarqueur(b1.marqueur);
const delai = rMcpjson.fichierVuAMs;

console.log(
  `\n[.mcp.json] init=${rMcpjson.init ? "oui" : "NON"} serveurs=[${rMcpjson.serveurs.join(", ")}]`
);
console.log(
  `  marqueur : ${tracesMcpjson.length} demarrage(s)` +
    (delai === null ? ", JAMAIS APPARU" : `, vu a ${delai} ms du montage`)
);

if (!rMcpjson.init) {
  noteNonMesure("le bras .mcp.json n'a pas emis system/init : rien n'a pu etre mesure");
  fs.rmSync(b1.dir, { recursive: true, force: true });
  sortir();
}

// ---------- C1 : la premisse elle-meme ----------
//
// `Number.isFinite` et non `=== null` : au premier run, le harnais calculait ce
// delai sans le RENDRE. `undefined` passait la garde ecrite pour `null`, puis
// donnait une fenetre NaN, et `Date.now() >= NaN` etant faux pour toujours, le
// vecteur attendait sans fin en ayant l'air de mesurer. Un sentinelle etroit
// devant une valeur qui peut manquer de plusieurs facons, c'est la meme famille
// que le digest de la chaine vide : la forme degeneree passe la garde.
if (!Number.isFinite(delai)) {
  // Le bras de reference n'a pas execute le temoin. On ne peut donc NI conclure
  // que .mcp.json demarre les serveurs, NI justifier une fenetre pour les bras
  // d'absence. Les deux tombent, et on le dit.
  noteNonMesure(
    `le temoin declare dans .mcp.json n'a jamais ecrit son marqueur dans les 30 s : ` +
      `la premisse "un .mcp.json demarre ses serveurs" n'est pas mesurable dans ce decor, ` +
      `et sans ce delai aucune fenetre d'absence n'est justifiable. Serveurs vus : ` +
      `[${rMcpjson.serveurs.join(", ")}]`
  );
  fs.rmSync(b1.dir, { recursive: true, force: true });
  sortir();
}

check(
  tracesMcpjson.length > 0,
  `C1: un MCP declare dans .mcp.json EXECUTE sa commande (${tracesMcpjson.length} demarrage(s), ` +
    `${delai} ms apres le montage)`
);
check(
  rMcpjson.serveurs.some((s) => s.startsWith(`${b1.serveur}:`)),
  `C1: le serveur du .mcp.json est inscrit dans la session (obtenu [${rMcpjson.serveurs.join(", ")}])`
);
check(
  rMcpjson.outils.some((o) => o.includes(b1.serveur)),
  `C1: son outil est EXPOSE a l'agent (aucune validation n'a ete demandee)`
);

// ---------- LA FENETRE, adossee au delai qu'on vient de mesurer ----------
//
// Multiplicateur 5, plancher 6 s : les memes bornes que mcp/etat-reel.mjs, ou
// FENETRE = 5 x le maximum observe est le delai au-dela duquel on cesse
// d'attendre, et le plancher interdit de conclure trop tot meme quand tout
// parait deja stable. Un seul echantillon ici (le bras ci-dessus) : la sonde S1
// en prendra plusieurs, et ce plancher est ce qui protege du sous-echantillonnage.
const FENETRE = Math.max(6000, 5 * delai);
console.log(`\nfenetre d'absence retenue : ${FENETRE} ms (5 x ${delai} ms, plancher 6000)\n`);

// ---------- bras 2 : settings.json ----------
console.log("montage settings.json (le site suppose mort)...");
const b2 = dossierAgent("settings", { ou: "settings" });
const rSettings = await monterSession(b2.dir, {
  attendreFichier: b2.marqueur,
  attenteFichierMs: FENETRE,
});
const tracesSettings = lignesMarqueur(b2.marqueur);

// ---------- bras 3 : A VIDE ----------
//
// Un compteur qui n'a jamais rendu zero ne compte rien. Ce bras ne declare le
// temoin NULLE PART : le marqueur doit etre absent, et c'est ce qui prouve que
// l'absence constatee au bras 2 est lisible.
console.log("montage A VIDE (aucune declaration nulle part)...");
const b3 = dossierAgent("vide", { ou: "nulle-part" });
const rVide = await monterSession(b3.dir, {
  attendreFichier: b3.marqueur,
  attenteFichierMs: FENETRE,
});
const tracesVide = lignesMarqueur(b3.marqueur);

console.log(
  `\n[settings] init=${rSettings.init ? "oui" : "NON"} serveurs=[${rSettings.serveurs.join(", ")}]` +
    ` marqueur=${tracesSettings.length} demarrage(s)`
);
console.log(
  `[a vide]   init=${rVide.init ? "oui" : "NON"} serveurs=[${rVide.serveurs.join(", ")}]` +
    ` marqueur=${tracesVide.length} demarrage(s)\n`
);

// LA FENETRE ANNONCEE DOIT ETRE CELLE QU'ON A REELLEMENT ATTENDUE. Le harnais
// rend la duree qu'il a tenue ; l'ecrire dans le libelle sans la verifier, ce
// serait rapporter un chiffre mesure ailleurs que la ou il est vrai.
const attenteTenue = Math.min(rSettings.attenduMs, rVide.attenduMs);

if (!rSettings.init || !rVide.init) {
  noteNonMesure("un bras d'absence n'a pas emis system/init : son absence ne prouverait rien");
} else if (attenteTenue < FENETRE) {
  noteNonMesure(
    `les bras d'absence n'ont tenu que ${attenteTenue} ms alors que la fenetre justifiee ` +
      `est de ${FENETRE} ms : leur absence de marqueur ne prouve rien`
  );
} else {
  // ---------- C0 : le compteur sait rendre zero ----------
  check(
    tracesVide.length === 0,
    `C0: A VIDE, aucun demarrage de temoin (obtenu ${tracesVide.length}) - l'absence est lisible`
  );
  check(
    rVide.serveurs.every((s) => s.startsWith("roster-bus:")),
    `C0: A VIDE, la session ne porte que roster-bus (obtenu [${rVide.serveurs.join(", ")}])`
  );

  // ---------- C2 : le site mort ----------
  check(
    tracesSettings.length === 0,
    `C2: un MCP declare dans settings.json n'execute RIEN apres ${FENETRE} ms ` +
      `(obtenu ${tracesSettings.length} demarrage(s))`
  );
  check(
    !rSettings.serveurs.some((s) => s.startsWith(`${b2.serveur}:`)),
    `C2: il n'est pas meme inscrit dans la session (obtenu [${rSettings.serveurs.join(", ")}])`
  );
  check(
    !rSettings.journal.includes(b2.serveur),
    `C2: son nom n'apparait NULLE PART dans le journal du CLI - la source n'est pas lue, ` +
      `elle n'est pas seulement refusee`
  );

  // ---------- C3 : le contraste, dans le meme run ----------
  check(
    tracesMcpjson.length > 0 && tracesSettings.length === 0,
    `C3: CONTRASTE MESURE dans le meme run - .mcp.json execute (${tracesMcpjson.length}), ` +
      `settings.json n'execute pas (${tracesSettings.length}), meme temoin, meme montage`
  );
}

for (const b of [b1, b2, b3]) fs.rmSync(b.dir, { recursive: true, force: true });
sortir();
