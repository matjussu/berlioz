// VECTEUR DE CONTRAT : le vocabulaire de statut est une SOURCE UNIQUE
// (src/lib/status-agent.mjs), importee par le producteur (supervisor.mjs), le
// mobile (index.html/etatAgent) et le bureau (via le .d.mts). Ce vecteur prouve
// que le desaccord est impossible sans qu'un test rougisse - et il est
// falsifiable DES DEUX COTES, pas seulement d'un.
//
// Repartition des garanties (a garder en tete) :
//   - BUREAU : verrouille par le TYPE. `Record<AgentState, string>` + AgentState
//     derive du .d.mts => tsc refuse un consommateur qui oublie une valeur, au
//     COMPILE-TIME, avant meme ce vecteur. C'est `pnpm build`/tsc qui le prouve.
//   - MOBILE : verrouille par CE VECTEUR (runtime). La coquille est du JS servi,
//     sans exhaustivite compile-time - c'est la ou vivait le bug du 23/07
//     (a.running vs a.status). L'invariant handled(mobile) == vocabulaire est
//     donc prouve ici.
//
// Leviers de falsification via le mecanisme beni ROSTER_SABOTAGE (sabotage.mjs),
// appliques ICI (le module reste pur/browser-safe) :
//   - status-value-unhandled       : SENS A (vocabulaire gagne une valeur non traitee)
//   - status-literal-outside-enum  : SENS B (conso traite une valeur hors vocabulaire)
//   - status-dts-drift             : DRIFT du type (.d.mts) vs runtime (.mjs)
// Plus un REJEU (sans levier) sur le vrai defaut historique a.running (avant 3cb13ad).
//
// Usage : node sidecar/test-status-enum.mjs
//   node ... ROSTER_SABOTAGE=status-value-unhandled      -> SENS A rougit
//   node ... ROSTER_SABOTAGE=status-literal-outside-enum -> SENS B rougit
//   node ... ROSTER_SABOTAGE=status-dts-drift            -> DRIFT rougit

import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { STATUS, STATUS_VALUES, estStatusConnu } from "../src/lib/status-agent.mjs";
import { sabotaged, announceSabotage } from "./src/sabotage.mjs";

// Un run sabote doit s'annoncer - jamais passer pour un run normal.
announceSabotage((msg) => console.log("[SABOTAGE]", JSON.stringify(msg.params)));

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

const setEq = (a, b) => {
  const A = new Set(a), B = new Set(b);
  return A.size === B.size && [...A].every((x) => B.has(x));
};

// ---------------------------------------------------------------------------
// PART 0 - ANTI-DEGENERE : un vecteur qui exerce zero valeur passerait a vide.
// Le compte n'est pas cosmetique : toute 6e valeur ajoutee au contrat DOIT
// forcer une mise a jour CONSCIENTE de ce chiffre ET de tous les consommateurs.
// Ne bumpe pas ce 5 pour faire taire un echec - traite la valeur partout. (Meme
// discipline que "ne pas retirer un sabotage pour faire taire l'avertissement".)
// ---------------------------------------------------------------------------
check(STATUS_VALUES.length === 5, `PART0: le vocabulaire compte exactement 5 valeurs (${STATUS_VALUES.join(", ")})`);
check(setEq(Object.values(STATUS), STATUS_VALUES), "PART0: STATUS (constantes) et STATUS_VALUES (vocabulaire) coincident");
check(estStatusConnu(STATUS.IDLE) && !estStatusConnu("zombie"), "PART0: estStatusConnu reconnait le declare et rejette l'inconnu");

// ---------------------------------------------------------------------------
// PART 1 - MOBILE : handled(mobile) == vocabulaire, falsifiable DES DEUX COTES.
//
// On evalue le VRAI etatAgent servi (pas une reimplementation), avec STATUS
// injecte, exactement comme le navigateur qui importe le contrat.
// ---------------------------------------------------------------------------
const idxUrl = new URL("./src/mobile/public/index.html", import.meta.url);
const idxHtml = fs.readFileSync(idxUrl, "utf8");
const etatAgent = extraireEtatAgent(idxHtml);

const estDeny = (e) => !e || /inconnu/i.test(e.libelle);

// Ce que le mobile TRAITE reellement : parmi les valeurs declarees comme
// constantes, celles qu'etatAgent ne renvoie pas en deny. En etat sain = les 5.
const manie = Object.values(STATUS).filter((v) => !estDeny(etatAgent(v)));

// Le VOCABULAIRE sous test. En production == STATUS_VALUES. Les leviers le
// perturbent pour prouver que l'invariant SAIT rougir - la propriete cassee
// est reelle (une valeur en trop / en moins), pas une mise en scene.
let vocab = [...STATUS_VALUES];
if (sabotaged("status-value-unhandled")) vocab = [...vocab, "paused"]; // SENS A
if (sabotaged("status-literal-outside-enum")) vocab = vocab.filter((v) => v !== STATUS.ERROR); // SENS B

// SENS A : chaque valeur du vocabulaire est traitee par le mobile. Rougit si on
// ajoute une valeur que la coquille ne sait pas afficher (retombe sur deny).
check(vocab.every((v) => manie.includes(v)),
  `SENS A: chaque valeur du vocabulaire est traitee par le mobile (aucune valeur non traitee) [vocab=${vocab.join(",")} manie=${manie.join(",")}]`);

// SENS B : le mobile ne traite AUCUNE valeur hors du vocabulaire. Rougit si un
// consommateur connait un status que la source unique ne declare pas.
check(manie.every((v) => vocab.includes(v)),
  `SENS B: le mobile ne traite aucune valeur hors du vocabulaire (conso subset source) [manie=${manie.join(",")} vocab=${vocab.join(",")}]`);

// ---------------------------------------------------------------------------
// PART 2 - DENY-BY-DEFAULT preserve (contre-preuve : reste VERTE). Une valeur
// hors vocabulaire tombe sur "etat inconnu", jamais "arrete" par defaut, et
// n'offre AUCUN geste. C'est le gain du 23/07, un cran plus loin - le lot ne
// doit pas le regresser.
// ---------------------------------------------------------------------------
{
  const e = etatAgent("zombie-jamais-declare");
  check(estDeny(e) && e.geste === null && e.enMarche === false,
    `PART2 DENY: une valeur hors vocabulaire -> "${e?.libelle}", aucun geste (jamais "arrete" par defaut)`);
}

// ---------------------------------------------------------------------------
// PART 3 - SENS B, versant SCAN + REJEU sur le vrai defaut historique.
//
// CRITERE DE MATCH (documente, car un scan de source est heuristique) : sur le
// texte d'index.html PRIVE DE SES COMMENTAIRES, on flague (a) tout `.running`
// (dans la coquille mobile, `.running` designe toujours un agent - il n'y a pas
// de connecteur ici), (b) tout litteral de statut ("idle"/"working"/...) en
// CODE. LIMITE CONNUE (au registre) : ce scan attrape les litteraux DIRECTS et
// `.running`, PAS un status construit dynamiquement (concatenation, variable).
// C'est un garde-fou contre le backslide realiste, pas une preuve d'absence
// absolue - l'invariant runtime de PART1 est la garantie forte, le scan est la
// ceinture.
// ---------------------------------------------------------------------------
function scanStatut(html) {
  const script = html
    .slice(html.indexOf("<script"))
    .replace(/\/\*[\s\S]*?\*\//g, "")     // blocs /* */
    .replace(/(^|[^:])\/\/.*$/gm, "$1");  // lignes // (sans casser http://)
  const viol = [];
  if (/\.running\b/.test(script)) viol.push(".running (champ agent inexistant)");
  for (const lit of STATUS_VALUES) {
    // litteral de statut en CODE (guillemets simples ou doubles).
    if (new RegExp(`['"]${lit}['"]`).test(script)) viol.push(`litteral "${lit}"`);
  }
  return viol;
}

check(scanStatut(idxHtml).length === 0,
  `PART3 SCAN: index.html courant ne lit aucun litteral de statut ni .running (${scanStatut(idxHtml).join(" / ") || "propre"})`);

// REJEU sur le commit fautif : avant 3cb13ad, index.html lisait `a.running`.
// Le scan DOIT rougir sur ce vrai defaut historique - falsification par rejeu,
// plus forte qu'un litteral fabrique. Si le git show echoue, on ERREUR (un
// rejeu qui ne peut pas tourner n'est pas un vert).
{
  let historique = null;
  try {
    historique = execFileSync(
      "git",
      ["show", "3cb13ad~1:sidecar/src/mobile/public/index.html"],
      { encoding: "utf8", cwd: new URL("..", import.meta.url).pathname }
    );
  } catch (e) {
    check(false, `PART3 REJEU: impossible de lire l'index.html d'avant 3cb13ad (${String(e?.message || e).split("\n")[0]})`);
  }
  if (historique !== null) {
    const violHist = scanStatut(historique);
    check(violHist.some((v) => v.includes(".running")),
      `PART3 REJEU: le scan ROUGIT sur le vrai defaut historique avant 3cb13ad (trouve: ${violHist.join(" / ")})`);
  }
}

// ---------------------------------------------------------------------------
// PART 4 - DRIFT .d.mts <-> .mjs. Le .d.mts re-declare l'union litterale (2e
// declaration, necessaire a l'exhaustivite TS du bureau). Cette dualite est une
// surface de derive : on exige que l'union du .d.mts == les valeurs runtime.
//
// LIMITE (au registre) : on parse le TEXTE du type par regex - meme famille
// heuristique que le scan. Il attrape une union litterale mal alignee, pas une
// acrobatie de type (union construite, importee, conditionnelle).
// ---------------------------------------------------------------------------
{
  const dts = fs.readFileSync(new URL("../src/lib/status-agent.d.mts", import.meta.url), "utf8");
  const m = dts.match(/export type AgentState\s*=\s*([^;]+);/);
  let dtsSet = m ? [...m[1].matchAll(/["']([a-z]+)["']/g)].map((x) => x[1]) : [];
  // Levier DRIFT : on simule un .d.mts qui a perdu une valeur que le .mjs a.
  if (sabotaged("status-dts-drift")) dtsSet = dtsSet.filter((v) => v !== STATUS.ERROR);
  check(m !== null, "PART4: l'union AgentState est lisible dans le .d.mts");
  check(setEq(dtsSet, Object.values(STATUS)),
    `PART4 DRIFT: l'union du .d.mts == les valeurs runtime du .mjs [dts=${dtsSet.join(",")} mjs=${Object.values(STATUS).join(",")}]`);
}

// ---------------------------------------------------------------------------
console.log("");
if (echecs === 0) {
  console.log("CONTRAT STATUS : PASS (source unique, invariant mobile des deux cotes, deny preserve, rejeu historique, drift type garde)");
  process.exit(0);
} else {
  console.log(`CONTRAT STATUS : ${echecs} echec(s)`);
  process.exit(1);
}

// --- helpers ---------------------------------------------------------------

// Extrait le VRAI etatAgent servi et l'evalue avec STATUS injecte (comme le
// navigateur). On evalue le code REEL, pas une copie - une copie deriverait.
function extraireEtatAgent(html) {
  const script = html
    .slice(html.indexOf("<script"))
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  const m = script.match(/function etatAgent\(status\)\s*\{[\s\S]*?\n\}/);
  if (!m) {
    check(false, "extraction: function etatAgent introuvable dans index.html");
    return () => ({ libelle: "inconnu", geste: null, enMarche: false });
  }
  // eslint-disable-next-line no-eval
  const fabrique = eval(`(function(STATUS){ return (${m[0].replace("function etatAgent", "function")}); })`);
  return fabrique(STATUS);
}
