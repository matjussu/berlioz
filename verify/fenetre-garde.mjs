// LA GARDE DE LA FENETRE DE DEPLOIEMENT : ou `verify:fenetre` a le droit de
// monter une branche.
//
// POURQUOI ELLE EXISTE (mesure du 11/09). Le vecteur fenetre-deploiement fait
// `git switch -c` puis `git branch -D` dans l'arbre OU IL TOURNE : c'est le
// geste qu'il mesure. Sa seule garde etait l'absence de
// ~/.roster-sentinelle/config.json, qu'il croyait disparu avec la sentinelle
// (29/08). Le fichier existait (date du 03/08), il designait un arbre de
// production encore present (~/berlioz-production, residu WSLg), et les quatre
// gardes structurelles passaient : lance depuis ~/projets/berlioz, l'arbre qui
// sert la production depuis la migration Windows-native, il changeait la
// branche de la prod. Une garde qui depend de l'ABSENCE d'un fichier errant
// tient jusqu'au jour ou le fichier revient.
//
// LA REGLE : le vecteur ne touche le .git que d'un worktree JETABLE DEDIE.
//   1. La RACINE d'un worktree LIE, jamais l'arbre principal d'un depot : son
//      repertoire git (`--absolute-git-dir`) differe du depot commun
//      (`--git-common-dir`). C'est le critere de git lui-meme ; "`.git` est un
//      fichier" ne suffirait pas, un depot initialise avec --separate-git-dir
//      en a un aussi.
//   2. NOMME comme jetable, explicitement : ROSTER_FENETRE_ARBRE_JETABLE doit
//      designer cet arbre (meme chemin reel). Un worktree lie ne suffit pas :
//      celui d'un autre agent en est un aussi, et on n'y monte pas de branche.
//
// ELLE LIT, ELLE N'ECRIT JAMAIS : un stat et trois `git rev-parse`. Le levier
// regle 9 `fenetre-garde-fragile` (ROSTER_SABOTAGE) la leve - tout arbre est
// alors accepte - et verify/fenetre-garde.test.mjs doit rougir.

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

/** La variable qui NOMME l'arbre jetable : le consentement, ecrit. */
export const ENV_ARBRE = "ROSTER_FENETRE_ARBRE_JETABLE";
/** Levier regle 9, lu dans ROSTER_SABOTAGE comme les autres leviers du depot. */
export const LEVIER = "fenetre-garde-fragile";

/** Le levier est-il pose ? */
export function gardeSabotee(env = process.env) {
  return (env.ROSTER_SABOTAGE ?? "")
    .split(",")
    .map((s) => s.trim())
    .includes(LEVIER);
}

const lire = (cwd, ...args) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/**
 * L'arbre `racine` est-il un worktree jetable dedie, nomme comme tel ?
 *
 * @param {string} racine  l'arbre ou le vecteur monterait sa branche
 * @param {{ env?: Record<string, string | undefined> }} [opts]
 * @returns {{ ok: boolean, raison: string }}
 */
export function arbreJetable(racine, { env = process.env } = {}) {
  if (gardeSabotee(env)) {
    return { ok: true, raison: `LEVIER ${LEVIER} : garde levee, aucun arbre n'est refuse` };
  }
  let reel;
  try {
    reel = fs.realpathSync(racine);
  } catch {
    return { ok: false, raison: `arbre introuvable : ${racine}` };
  }
  let gitDir;
  let commun;
  let sommet;
  try {
    gitDir = fs.realpathSync(lire(reel, "rev-parse", "--absolute-git-dir"));
    commun = fs.realpathSync(path.resolve(reel, lire(reel, "rev-parse", "--git-common-dir")));
    sommet = fs.realpathSync(lire(reel, "rev-parse", "--show-toplevel"));
  } catch {
    return { ok: false, raison: `${reel} n'est pas un arbre git lisible` };
  }
  if (sommet !== reel) {
    return { ok: false, raison: `${reel} n'est pas la racine de son arbre (${sommet})` };
  }
  // AVANT le nom : l'arbre principal est refuse MEME nomme. Nommer l'arbre de
  // production par erreur ne doit rien ouvrir.
  if (gitDir === commun) {
    return {
      ok: false,
      raison: `${reel} est l'arbre PRINCIPAL de son depot (${commun}) : le vecteur n'y monte jamais de branche`,
    };
  }
  const nomme = env[ENV_ARBRE];
  if (!nomme) {
    return {
      ok: false,
      raison: `${reel} est un worktree lie, mais ${ENV_ARBRE} n'est pas pose : il doit etre NOMME comme jetable`,
    };
  }
  let nommeReel;
  try {
    nommeReel = fs.realpathSync(nomme);
  } catch {
    return { ok: false, raison: `${ENV_ARBRE}=${nomme} : chemin introuvable` };
  }
  if (nommeReel !== reel) {
    return { ok: false, raison: `${ENV_ARBRE} designe ${nommeReel}, pas cet arbre (${reel})` };
  }
  return { ok: true, raison: `worktree lie ${reel}, nomme jetable (depot ${commun})` };
}
