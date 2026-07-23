// EXTRACTION DE LA PREMIERE LIGNE D'ECHEC d'une sortie de test.
//
// Pourquoi (incident D9, 22/07) : quand un test de la suite echoue en MILIEU de
// run, la queue (les 6 dernieres lignes) est souvent TOUTE OK - le rapport ne
// montrait donc RIEN de l'echec, et obligeait a rejouer a la main pour deviner
// QUEL check est tombe. La cause du flaky D9 a ainsi ete PERDUE. La premiere
// ligne FAIL dit QUOI a echoue, tout de suite, sans rejeu.
//
// Cet extracteur est un INSTRUMENT DE MESURE : il doit savoir echouer. Il est
// donc dans un module a part (testable sans lancer le harnais) et porte un
// levier de degradation (sabotage) pour prouver que son vecteur distingue un
// extracteur qui fonctionne d'un extracteur muet. Voir test-falsify-report.mjs.

import { sabotaged } from "./sabotage.mjs";

// Motifs d'echec qu'un script de la suite peut emettre :
//   - `check()` imprime "FAIL " (test-projet, test-mobile, ...)
//   - node:assert jette "AssertionError"
//   - un throw non rattrape : "Error:" / "ERREUR"
//   - TAP : "not ok"
//   - le harnais lui-meme : "[TIMEOUT]"
const MOTIFS_FAIL = /(^|\s)FAIL(\s|$)|\bnot ok\b|AssertionError|Error:|ERREUR|\[TIMEOUT\]|\btimeout\b/i;

/**
 * Rend `{ numero, extrait }` de la premiere ligne d'echec (+ une ligne de
 * contexte avant, deux apres), ou `null` s'il n'y a aucun echec reperable.
 * `numero` est 1-indexe (la ligne telle qu'un humain la compte).
 */
export function premiereLigneFail(out) {
  // Degradation DELIBEREE (sabotage report-first-fail-degraded) : l'extracteur
  // devient muet, comme s'il n'existait pas. Sert UNIQUEMENT a prouver que son
  // vecteur rougit quand l'instrument ne mesure plus. Inerte en prod.
  if (sabotaged("report-first-fail-degraded")) return null;

  const lignes = String(out ?? "").split("\n");
  const i = lignes.findIndex((l) => MOTIFS_FAIL.test(l));
  if (i === -1) return null;
  const de = Math.max(0, i - 1);
  const a = Math.min(lignes.length, i + 3);
  return {
    numero: i + 1,
    extrait: lignes.slice(de, a).map((l) => l.trimEnd()).filter(Boolean).join("\n      "),
  };
}
