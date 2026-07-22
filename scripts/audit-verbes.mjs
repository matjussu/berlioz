// AUDIT DES VERBES : qui, dans l'interface, peut declencher chaque methode ?
//
// Motif releve six fois en deux jours : le moteur expose une methode, l'ecran
// existe, et AUCUN geste ne la declenche. Chaque cas a ete trouve en recette,
// un par un, par hasard. Ce script remplace le hasard par un inventaire.
//
// Il ne juge rien. Il etablit, methode par methode, la liste des appelants
// cote interface, et laisse le classement a un humain - un verbe sans
// appelant peut etre un bug OU un choix assume, et cette difference ne se
// lit pas dans le code.
//
// GARDES ANTI-FAUX-VERT (une preuve sur zero element doit echouer) :
//   - zero methode trouvee = l'extraction est cassee, on s'arrete ;
//   - zero appelant trouve TOUTES methodes confondues = le balayage est
//     casse, on s'arrete. Un rapport "tout est mort" est bien plus
//     probablement un instrument casse qu'une verite sur le code ;
//   - un appel construit dynamiquement rend l'inventaire litteral FAILLIBLE :
//     il est signale en tete de rapport, jamais passe sous silence.
//
// Usage : node scripts/audit-verbes.mjs [--json]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SUPERVISEUR = path.join(RACINE, "sidecar/src/supervisor.mjs");

/** Fichiers d'INTERFACE : ce que l'utilisateur peut atteindre. */
const ZONES = [
  { nom: "bureau", racine: path.join(RACINE, "src"), exts: [".ts", ".tsx"] },
  {
    nom: "mobile",
    racine: path.join(RACINE, "sidecar/src/mobile/public"),
    exts: [".html", ".js"],
  },
];

function fichiers(racine, exts) {
  const out = [];
  const walk = (d) => {
    let noms;
    try {
      noms = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const n of noms) {
      const abs = path.join(d, n.name);
      if (n.isDirectory()) walk(abs);
      else if (exts.includes(path.extname(n.name))) out.push(abs);
    }
  };
  walk(racine);
  return out;
}

// ---------------------------------------------------------------------------
// 1. La table RPC, lue dans la source
// ---------------------------------------------------------------------------
const sourceSup = fs.readFileSync(SUPERVISEUR, "utf8");
const METHODES = [];
sourceSup.split("\n").forEach((ligne, i) => {
  const m = ligne.match(/^\s{2}"([a-z][a-zA-Z0-9.]*)":\s/);
  if (m) METHODES.push({ nom: m[1], ligne: i + 1 });
});
if (METHODES.length === 0) {
  console.error(
    "ABANDON : aucune methode extraite du superviseur. L'extraction est " +
      "cassee (la table a change de forme ?). Un inventaire vide passerait " +
      "pour 'rien a signaler'."
  );
  process.exit(2);
}

// ---------------------------------------------------------------------------
// 2. Les appelants, cote interface
// ---------------------------------------------------------------------------
const index = [];
for (const zone of ZONES) {
  for (const f of fichiers(zone.racine, zone.exts)) {
    const lignes = fs.readFileSync(f, "utf8").split("\n");
    lignes.forEach((l, i) =>
      index.push({
        zone: zone.nom,
        fichier: path.relative(RACINE, f),
        ligne: i + 1,
        texte: l,
      })
    );
  }
}
if (index.length === 0) {
  console.error("ABANDON : aucun fichier d'interface lu. Le balayage est casse.");
  process.exit(2);
}

const resultats = METHODES.map((m) => {
  const appelants = index
    .filter((l) => l.texte.includes(`"${m.nom}"`) || l.texte.includes(`'${m.nom}'`))
    .map((l) => `${l.fichier}:${l.ligne}`);
  return { ...m, appelants };
});

const sansAppelant = resultats.filter((r) => r.appelants.length === 0);
if (sansAppelant.length === resultats.length) {
  console.error(
    "ABANDON : AUCUNE methode n'a d'appelant. C'est bien plus probablement " +
      "un instrument casse qu'une verite sur le code."
  );
  process.exit(2);
}

// ---------------------------------------------------------------------------
// 3. Ce qui rend cet inventaire faillible : les appels non litteraux
// ---------------------------------------------------------------------------
// Un `request(\`agent.${x}\`)` n'apparait dans aucune recherche litterale :
// une methode serait declaree "verbe manquant" alors qu'elle est appelee.
const dynamiques = index.filter((l) =>
  /\brequest[<(]/.test(l.texte) && !/request<[^>]*>\(\s*["']/.test(l.texte) && !/request\(\s*["']/.test(l.texte)
);

// ---------------------------------------------------------------------------
// 4. Rapport
// ---------------------------------------------------------------------------
if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ resultats, dynamiques, }, null, 2));
  process.exit(0);
}

console.log("AUDIT DES VERBES - qui peut declencher quoi depuis l'interface\n");
console.log(`Methodes exposees par le superviseur : ${METHODES.length}`);
console.log(`Lignes d'interface balayees          : ${index.length}`);
console.log(
  `Zones                                : ${ZONES.map((z) => z.nom).join(", ")}\n`
);

if (dynamiques.length) {
  console.log("ATTENTION - appels non litteraux reperes : cet inventaire peut");
  console.log("declarer 'manquant' un verbe pourtant appele. A lever a la main :");
  for (const d of dynamiques) console.log(`  ${d.fichier}:${d.ligne}  ${d.texte.trim()}`);
  console.log("");
} else {
  console.log("Aucun appel construit dynamiquement : la recherche litterale suffit.\n");
}

const largeur = Math.max(...resultats.map((r) => r.nom.length));
console.log("METHODES ATTEIGNABLES DEPUIS L'INTERFACE");
for (const r of resultats.filter((x) => x.appelants.length))
  console.log(`  ${r.nom.padEnd(largeur)}  ${r.appelants.join(", ")}`);

console.log("\nVERBES MANQUANTS - aucun appelant dans l'interface");
for (const r of sansAppelant) console.log(`  ${r.nom.padEnd(largeur)}  supervisor.mjs:${r.ligne}`);

console.log(
  `\nTotal : ${resultats.length - sansAppelant.length} atteignables, ` +
    `${sansAppelant.length} sans appelant.`
);
console.log(
  "Un verbe sans appelant n'est PAS automatiquement un bug : le classement " +
    "(bug / choix assume / ambigu) est un jugement humain, pas une sortie de script."
);
