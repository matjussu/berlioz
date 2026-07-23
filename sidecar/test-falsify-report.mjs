// VECTEUR de l'INSTRUMENT : premiereLigneFail doit savoir echouer.
//
// Le correctif d'outillage (garder la 1ere ligne FAIL, pas la queue) est un
// instrument de mesure. Un instrument qui rate en SILENCE - rend la queue, ou
// rien, au lieu de la ligne FAIL - ferait diagnostiquer sur une fausse ligne,
// pire que pas d'outillage. On le prouve : sortie synthetique ou le FAIL est
// ENFOUI (la queue est toute OK, comme le cas D9 du 22/07), et on exige que
// l'extracteur rende CETTE ligne. Falsifiable : sous report-first-fail-degraded
// l'extracteur devient muet -> ce vecteur rougit.
//
// Usage : node test-falsify-report.mjs
//   ROSTER_SABOTAGE=report-first-fail-degraded node test-falsify-report.mjs  -> ROUGE

import { premiereLigneFail } from "./src/falsify-report.mjs";

let fail = 0;
const check = (ok, label) => { console.log(`${ok ? "OK  " : "FAIL"} ${label}`); if (!ok) fail++; };

// Sortie synthetique : 20 lignes, le FAIL en ligne K=5, ENFOUI - les 6
// dernieres lignes (l'ancienne queue) sont TOUTES OK. Reproduit exactement le
// piege D9 : l'echec est la, mais la queue ne le montre pas.
const K = 5;
const lignes = [];
for (let n = 1; n <= 20; n++) {
  lignes.push(n === K ? "FAIL D9: apercu REFUSE pour un chemin qui n'est pas un asset du projet" : `OK   D${n}: verifie`);
}
const out = lignes.join("\n");

// Garde anti-degenere : le piege DOIT etre reel - la queue ne contient aucun
// FAIL, sinon ce vecteur ne prouverait rien (il testerait un cas facile).
const queue6 = out.split("\n").slice(-6).join("\n");
check(!/FAIL/.test(queue6), "PIEGE REEL : la queue-6 ne contient AUCUN FAIL (l'ancien outillage etait aveugle ici)");

const r = premiereLigneFail(out);
check(r !== null, "l'extracteur TROUVE une ligne d'echec (pas muet)");
check(r?.numero === K, `l'extracteur rend la BONNE ligne enfouie (attendu ${K}, obtenu ${r?.numero ?? "null"})`);
check(/apercu REFUSE/.test(r?.extrait ?? ""), "l'extrait porte la VRAIE ligne FAIL, pas une ligne OK de queue");

// Contre-epreuve de robustesse : une sortie SANS echec -> null (il n'invente
// pas un FAIL la ou il n'y en a pas).
check(premiereLigneFail("OK  a\nOK  b\nOK  c") === null, "sortie sans echec -> null (aucune invention)");

console.log("");
if (fail === 0) { console.log("OUTILLAGE 1ere-ligne-FAIL : PASS (trouve l'echec enfoui, pas d'invention)"); process.exit(0); }
else { console.log(`OUTILLAGE 1ere-ligne-FAIL : ${fail} ECHEC(S)`); process.exit(1); }
