// DEPENDANCES ENTRE ORDRES - vecteurs V5 a V8 du CONTRACT v0.4.
//
// SUITE A SEC : aucun bus, aucun disque, aucune horloge. Le calcul est un
// graphe pur, et un graphe n'a besoin de rien d'autre que de lui-meme pour
// etre juge.
//
// Les quatre vecteurs sont ceux ECRITS AU CONTRAT avant l'implementation, dans
// la lignee de V1-V4. C'est la regle qui a fait tenir le travail cross-agent :
// le bus est une frontiere entre un producteur et un consommateur qui ne se
// lisent pas, et documenter apres coup revient a leur demander de deviner ce
// qu'on a deja fige.
//
// FALSIFICATION DIFFERENTIELLE, meme forme qu'au lot precedent : chaque levier
// est joue dans un process a lui, l'observation honnete dans un autre, et on
// exige d'abord qu'elles DIFFERENT. Sans cette premiere condition, une
// assertion qui juge l'etat sabote dans l'absolu continue de passer le jour ou
// l'honnete vaut deja le mensonge - c'est ce qui est arrive a
// pont-visibilite-ui, et c'est le defaut que ce projet traque.
//
// Usage : node test-dependances.mjs
//         node test-dependances.mjs --observer   (interne)

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { calculerDependances } from "./src/projects/dependances.mjs";

const __filename = fileURLToPath(import.meta.url);

/** Un ordre, reduit a ce que le calcul regarde. */
const o = (order_id, status, depends_on) => ({ order_id, status, depends_on });

// ---------------------------------------------------------------------------
// Decors des quatre vecteurs
// ---------------------------------------------------------------------------

// V5 : le cas par defaut. Aucun champ, et rien ne doit changer par rapport a
// l'avant-v0.4.
const V5 = [o("A", "acked")];

// V6 : la chaine. C attend B, B attend A. L'aval de A vaut DEUX.
const V6 = [o("A", "acked"), o("B", "acked", ["A"]), o("C", "acked", ["B"])];

// V7 : le cycle, et l'auto-dependance qui en est le cas degenere.
const V7 = [o("A", "acked", ["B"]), o("B", "acked", ["A"])];
const V7_AUTO = [o("A", "acked", ["A"])];

// V8 : l'amont livre, et l'amont inconnu.
const V8_LIVRE = [o("A", "done"), o("B", "acked", ["A"])];
const V8_COUPURE = [o("A", "acked"), o("B", "done", ["A"]), o("C", "acked", ["B"])];
const V8_INCONNU = [o("B", "acked", ["JAMAIS-VU"])];

// ---------------------------------------------------------------------------
// Observateur : ce que le calcul REND, en JSON. Meme programme, avec ou sans
// levier ; c'est le parent qui compare.
// ---------------------------------------------------------------------------

function observer() {
  const vue = (ordres, id) => {
    const r = calculerDependances(ordres).get(id);
    return { aval: r.aval, cycle: r.cycle, amont_inconnu: r.amont_inconnu, depends_on: r.depends_on };
  };
  return {
    v5: vue(V5, "A"),
    v6_A: vue(V6, "A"),
    v6_B: vue(V6, "B"),
    v6_C: vue(V6, "C"),
    v7: vue(V7, "A"),
    v7_auto: vue(V7_AUTO, "A"),
    v8_livre: vue(V8_LIVRE, "A"),
    v8_coupure: vue(V8_COUPURE, "A"),
    v8_inconnu: vue(V8_INCONNU, "B"),
  };
}

if (process.argv.includes("--observer")) {
  process.stdout.write(JSON.stringify(observer()));
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Harnais
// ---------------------------------------------------------------------------

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
  return ok;
};

function observerAvec(levier) {
  const r = spawnSync("node", [__filename, "--observer"], {
    encoding: "utf8",
    // Pose EXPLICITEMENT, vide compris : sans ce vidage, un levier deja
    // present dans l'environnement saboterait aussi le cote dit honnete, les
    // deux seraient identiques, et la comparaison ne mesurerait plus rien.
    env: { ...process.env, ROSTER_SABOTAGE: levier ?? "" },
  });
  if (r.status !== 0) throw new Error(`observateur (${levier ?? "honnete"}) : ${r.stderr}`);
  return JSON.parse(r.stdout);
}

function falsifier(honnete, levier, champ, lire, attendu, propos) {
  const sabote = observerAvec(levier);
  const a = JSON.stringify(lire(honnete[champ]));
  const b = JSON.stringify(lire(sabote[champ]));
  if (!check(a !== b, `[${levier}] le levier CHANGE l'observation (${champ} : ${a} -> ${b})`)) {
    console.log("     ATTENTION : le levier n'a rien change, la preuve est VIDE.");
  }
  check(
    b === JSON.stringify(attendu),
    `[${levier}] sous levier, ${champ} vaut le mensonge attendu (${b}) - garantie : ${propos}`,
  );
}

// ---------------------------------------------------------------------------
// A. Les quatre vecteurs du contrat
// ---------------------------------------------------------------------------

console.log("\n--- A. Vecteurs V5 a V8 du CONTRACT v0.4 ---");
const h = observerAvec(null);

check(
  h.v5.depends_on.length === 0 && h.v5.aval === 0 && h.v5.cycle === null && h.v5.amont_inconnu.length === 0,
  "V5 : un ordre SANS depends_on se comporte exactement comme avant v0.4",
);

check(h.v6_A.aval === 2, `V6 : l'aval de A est TRANSITIF - deux ordres l'attendent (obtenu ${h.v6_A.aval})`);
check(h.v6_B.aval === 1, `V6 : l'aval de B vaut un (obtenu ${h.v6_B.aval})`);
check(h.v6_C.aval === 0, `V6 : le dernier de la chaine ne bloque personne (obtenu ${h.v6_C.aval})`);

check(
  Array.isArray(h.v7.cycle) && h.v7.cycle.length >= 2,
  `V7 : le cycle est NOMME en clair (${JSON.stringify(h.v7.cycle)})`,
);
check(
  Array.isArray(h.v7_auto.cycle) && h.v7_auto.cycle[0] === "A",
  `V7 : l'auto-dependance est un cycle de longueur un (${JSON.stringify(h.v7_auto.cycle)})`,
);
// La TERMINAISON est prouvee par le simple fait qu'on arrive ici : sans
// marquage des visites, l'observateur ne serait jamais sorti et le harnais
// aurait rendu la main sur un timeout.
check(true, "V7 : le calcul TERMINE sur un graphe cyclique (l'observateur a rendu)");

check(h.v8_livre.aval === 0, `V8 : un ordre LIVRE ne bloque plus rien (obtenu ${h.v8_livre.aval})`);
check(
  h.v8_coupure.aval === 0,
  `V8 : un livre COUPE la chaine - ce qui l'attendait n'attend plus l'amont (obtenu ${h.v8_coupure.aval})`,
);
check(
  h.v8_inconnu.amont_inconnu.length === 1 && h.v8_inconnu.amont_inconnu[0] === "JAMAIS-VU",
  "V8 : un amont INCONNU du bus est nomme (on ne peut pas prouver sa livraison)",
);

// ---------------------------------------------------------------------------
// B. Chaque regle prouve qu'elle sait echouer
// ---------------------------------------------------------------------------

console.log("\n--- B. Falsification differentielle ---");

falsifier(
  h, "deps-non-transitif", "v6_A", (v) => v.aval, 1,
  "la fermeture est TRANSITIVE - un compte direct sous-estime, et le plus quand la chaine est longue",
);

falsifier(
  h, "deps-amont-livre-bloque", "v8_livre", (v) => v.aval, 1,
  "un ordre livre ne bloque plus - sinon le compteur ne redescend jamais",
);

falsifier(
  h, "deps-cycle-avale", "v7", (v) => v.cycle, null,
  "un cycle est NOMME - c'est une erreur de dispatch, pas une donnee",
);

falsifier(
  h, "deps-amont-inconnu-ignore", "v8_inconnu", (v) => v.amont_inconnu, [],
  "un amont inconnu est nomme - un ordre dont l'amont a ete perdu ne doit pas paraitre libre",
);

console.log(failures ? `\nVERIF : ${failures} echec(s)` : "\nVERIF COMPLETE : tout est vert");
process.exit(failures ? 1 : 0);
