// LA FENETRE DE DEPLOIEMENT EST-ELLE FERMEE ? - temoin positif (03/08).
//
// CE QU'IL PROUVE, ET C'EST UNE PROPRIETE NEGATIVE : monter une branche dans
// l'arbre de TRAVAIL puis provoquer un relevement ne change PAS ce que sert la
// production.
//
// POURQUOI UNE PROPRIETE NEGATIVE DEMANDE UN CONTROLE POSITIF. « La production
// n'a pas bouge » et « je n'ai rien mesure » rendent le meme vert. Ce vecteur
// serait donc satisfait par un arbre de travail ou l'on n'a rien monte, par un
// releveur casse, ou par deux arbres qui se trouvent porter la meme version -
// trois facons de ne rien prouver. Il porte pour cela DEUX temoins positifs,
// dans le meme run, avant l'assertion centrale :
//
//   T1 - les deux arbres annoncent des versions DIFFERENTES a l'instant du
//        test. Sans ca la comparaison finale est vide : elle passerait meme si
//        la sentinelle servait encore l'arbre de travail.
//   T2 - l'arbre de travail annonce bien la branche temoin. Sans ca, on n'a
//        pas monte ce qu'on croit avoir monte, et « la production n'a pas
//        bouge » ne dit rien de la fenetre.
//
// Si l'un des deux echoue, l'assertion centrale n'est PAS evaluee : elle
// serait un vert sans contenu, et un vert sans contenu est pire qu'un rouge
// parce qu'on cesse de regarder. Le vecteur s'arrete en accusant l'instrument.
//
// CE QU'IL NE PROUVE PAS. Il ne dit rien de la fenetre de la SENTINELLE
// elle-meme : son processus charge son code une fois pour toutes au demarrage,
// donc un `git switch` dans l'arbre de travail ne peut pas l'atteindre non
// plus, mais c'est pour une autre raison que celle testee ici. Il ne dit rien
// non plus des modifications NON COMMITEES : les deux releveurs lisent
// `.git/HEAD`, et le champ `portee` le porte lui-meme.
//
// IL COUPE LA PRODUCTION QUELQUES SECONDES. Le relevement est provoque pour de
// vrai, par la porte de la sentinelle - c'est le seul moyen de mesurer un
// effet plutot qu'une intention. Ne pas le lancer pendant que quelqu'un
// regarde son telephone.
//
// IL NE TOURNE QUE DANS UN WORKTREE JETABLE DEDIE (garde du 11/09,
// verify/fenetre-garde.mjs). Il fait `git switch -c` et `git branch -D` dans
// l'arbre ou il tourne : lance depuis ~/projets/berlioz, qui sert la
// production depuis la migration Windows-native, il changeait la branche de la
// prod. La garde est evaluee EN TETE, avant toute lecture de config, et
// reevaluee avant chaque commande qui ecrit dans le .git. Elle refuse l'arbre
// principal d'un depot, meme nomme, et un worktree lie qui n'est pas nomme
// jetable. Un refus sort en rouge (exit 1), jamais en SKIP.
//
// Usage, depuis un worktree jetable cree pour lui :
//   ROSTER_FENETRE_ARBRE_JETABLE=$PWD node verify/fenetre-deploiement.verif.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { makeCheck } from "../../.claude/verify-kit/harness.mjs";
import { ENV_ARBRE, arbreJetable } from "./fenetre-garde.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const ARBRE_TRAVAIL = path.resolve(ICI, "..");

// LA GARDE, AVANT TOUT LE RESTE. Un refus n'est pas un SKIP : un vecteur lance
// au mauvais endroit doit le dire en rouge, pas se taire en vert.
const garde = arbreJetable(ARBRE_TRAVAIL);
if (!garde.ok) {
  console.error(
    `REFUS fenetre-deploiement : ${garde.raison}\n` +
      "  Ce vecteur monte une branche (git switch -c, git branch -D) dans l'arbre ou il tourne.\n" +
      `  Il ne tourne que dans un worktree jetable dedie, nomme par ${ENV_ARBRE}. Jamais dans l'arbre principal.`
  );
  process.exit(1);
}

// LE CHEMIN DE LA CONFIG EST SURCHARGEABLE, ET C'EST LE LEVIER DE
// FALSIFICATION. Sans lui, ce vecteur ne saurait etre exerce QUE sur une
// installation deja separee - donc il ne pourrait jamais montrer qu'il rougit.
// Avec lui, on lui presente une config qui decrit l'ARRANGEMENT D'AVANT
// (production = arbre de travail) et on exige le rouge, depuis un worktree
// jetable :
//
//   ROSTER_FENETRE_ARBRE_JETABLE=$PWD ROSTER_SENTINELLE_CONFIG=/tmp/config-avant.json \
//     node verify/fenetre-deploiement.verif.mjs
//
// Ce que ce levier ne falsifie PAS, et il faut le lire avec : il exerce la
// garde structurelle, pas l'assertion centrale. Falsifier celle-ci pour de
// vrai demanderait de re-pointer la sentinelle VIVANTE sur l'arbre de travail
// puis d'y monter une branche - c'est-a-dire de reproduire l'incident sur le
// telephone de Matteo. On ne le fait pas : le defaut a deja ete observe en
// vrai, date et mesure, les 01 et 02/08 (BACKLOG 6.11), et un rejeu sur le
// terrain reel vaut mieux qu'un sabotage synthetique. La garde de l'arbre a,
// elle, son propre levier (`fenetre-garde-fragile`, verify/fenetre-garde.test.mjs).
const CONFIG =
  process.env.ROSTER_SENTINELLE_CONFIG ||
  path.join(os.homedir(), ".roster-sentinelle", "config.json");
const SECRET_F = path.join(os.homedir(), ".roster-sentinelle", "secret");
const BRANCHE_TEMOIN = "temoin/fenetre-deploiement";

const { check, done } = makeCheck();
const { versionArbre } = await import(path.join(ARBRE_TRAVAIL, "sidecar/src/version-arbre.mjs"));

const git = (cwd, ...args) =>
  execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

/** TOUTE commande qui ECRIT dans le .git passe ici : la garde est reevaluee
 *  juste avant, pas seulement en tete. La lecture (rev-parse, branch --list)
 *  reste sur `git`. */
function gitMutant(...args) {
  const g = arbreJetable(ARBRE_TRAVAIL);
  if (!g.ok) throw new Error(`REFUS avant git ${args.join(" ")} : ${g.raison}`);
  return git(ARBRE_TRAVAIL, ...args);
}

/** Ce que la page ANNONCE servir, ou null. On lit l'effet, jamais l'intention. */
async function versionServie(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/`, {
      signal: AbortSignal.timeout(4000),
    });
    const html = await r.text();
    const m = html.match(/<meta name="berlioz-version" content="([^"]*)"/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

async function attendreVersionServie(port, essais = 20) {
  for (let i = 0; i < essais; i++) {
    const v = await versionServie(port);
    if (v) return v;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return null;
}

// ---------------------------------------------------------------------------
// STRUCTURE : ou vit la production, et est-ce vraiment ailleurs ?
// ---------------------------------------------------------------------------
// LA CONFIG DE LA SENTINELLE N'EST PLUS UNE GARDE. Ce bloc disait le vecteur
// "DORMANT depuis le retrait de la sentinelle (29/08)" : c'etait faux. Sa
// dormance tenait a l'ABSENCE de ~/.roster-sentinelle/config.json, et ce
// fichier existait (date du 03/08), designant ~/berlioz-production, residu
// WSLg encore present : les gardes structurelles ci-dessous passaient (mesure
// du 11/09). La garde de l'arbre, en tete, est desormais ce qui l'empeche de
// toucher la production. L'absence de config sort en SKIP, APRES elle : sans
// sentinelle, il n'y a ni arbre de production a comparer ni relevement a
// provoquer. Le harnais compte ce SKIP comme un verdict incomplet (exit 1,
// mesure du 11/09) : rien n'est mesure, donc rien n'est vert, et c'est juste.
// Le vecteur reste A RE-SOURCER sans la sentinelle (detection d'arbre +
// relevement depuis le lanceur wsl.exe de la migration, BACKLOG 0-terdecies).
if (!fs.existsSync(CONFIG)) {
  console.log(
    "SKIP fenetre-deploiement : pas de config de sentinelle (retiree le 29/08), vecteur a re-sourcer " +
      "(pendant migration Windows-native). La propriete de surete reste a re-couvrir."
  );
  process.exit(0);
}
const cfg = JSON.parse(fs.readFileSync(CONFIG, "utf8"));

// L'arbre servi se deduit du PROGRAMME LANCE, pas du `cwd` : les modules se
// resolvent par `import.meta.url`. Deduire du cwd marcherait aujourd'hui et
// mentirait le jour ou les deux different.
const lance = cfg.argv?.[1];
const PROD = lance ? path.resolve(lance, "..", "..", "..") : null;

// LES GARDES STRUCTURELLES SONT COLLECTEES : si l'une d'elles tombe, on
// n'entre PAS dans la phase qui a des effets de bord (monter une branche,
// redemarrer Berlioz). Un vecteur qui vient d'etablir que le dispositif n'est
// pas en place n'a aucune raison d'aller pousser la production - et c'est ce
// qu'il faisait au premier jet, y compris quand on l'exercait avec le levier
// de falsification.
const structurel = [];
const checkStruct = (ok, label) => {
  structurel.push(check(ok, label));
  return ok;
};

checkStruct(Boolean(PROD), `la config designe un arbre de production (${PROD ?? "aucun"})`);
checkStruct(
  PROD && fs.realpathSync(PROD) !== fs.realpathSync(ARBRE_TRAVAIL),
  `l'arbre de production est DISTINCT de l'arbre de travail\n     production : ${PROD}\n     travail    : ${ARBRE_TRAVAIL}`
);
checkStruct(
  PROD && fs.existsSync(path.join(PROD, ".git")) &&
    fs.statSync(path.join(PROD, ".git")).isDirectory(),
  ".git de la production est un DOSSIER (un worktree rendrait `versionArbre` null, " +
    "donc le badge muet - mesure du 03/08)"
);
checkStruct(
  cfg.cwd && PROD && fs.realpathSync(cfg.cwd) === fs.realpathSync(PROD),
  "le `cwd` de la sentinelle designe le meme arbre que le programme lance " +
    "(sinon la trace de relevement decrirait un arbre que l'on ne sert pas)"
);

// ---------------------------------------------------------------------------
// DEPENDANCES : on verifie la PRESENCE, jamais le succes d'une installation.
//
// Mesure du 03/08 : `pnpm install` lance dans `<prod>/sidecar` sans
// `--ignore-workspace` remonte au `pnpm-workspace.yaml` de la racine, installe
// les 426 paquets du front, laisse les trois dependances d'execution ABSENTES,
// et rend « done » sans erreur. Un vecteur qui se fierait au succes de
// l'installation aurait valide un arbre ou Berlioz ne demarre pas.
// ---------------------------------------------------------------------------
for (const p of ["ws", "zod", "@anthropic-ai/claude-agent-sdk"]) {
  const pkg = PROD && path.join(PROD, "sidecar", "node_modules", p, "package.json");
  let v = null;
  try {
    v = JSON.parse(fs.readFileSync(pkg, "utf8")).version;
  } catch {
    /* absent */
  }
  check(Boolean(v), `dependance d'execution presente en production : ${p}${v ? ` (${v})` : " ABSENTE"}`);
}

// ---------------------------------------------------------------------------
// LE TEMOIN. On monte une branche dans l'arbre de travail, pour de vrai.
// ---------------------------------------------------------------------------
if (structurel.some((ok) => !ok)) {
  console.error(
    "\nARRET AVANT LA PHASE A EFFETS DE BORD.\n" +
      "  Une garde structurelle est tombee : le dispositif de separation n'est\n" +
      "  pas en place. Monter une branche et redemarrer Berlioz maintenant ne\n" +
      "  prouverait rien et pousserait la production pour rien."
  );
  done();
}

const brancheDepart = git(ARBRE_TRAVAIL, "rev-parse", "--abbrev-ref", "HEAD");
const PORT_MOBILE = Number(process.env.ROSTER_MOBILE_PORT || 8792);
const PORT_SENTINELLE = Number(cfg.port ?? 8791);

const servieAvant = await attendreVersionServie(PORT_MOBILE);
check(
  Boolean(servieAvant),
  `la production sert quelque chose AVANT le test (${servieAvant ?? "rien"})`
);

let monte = false;
try {
  // Une branche jetable, creee depuis l'etat courant. Les modifications non
  // commitees suivent le changement de branche et reviennent avec lui.
  try {
    gitMutant("branch", "-D", BRANCHE_TEMOIN);
  } catch (e) {
    // Elle n'existait pas. Un REFUS de la garde, lui, ne s'avale pas.
    if (/^REFUS/.test(e.message)) throw e;
  }
  gitMutant("switch", "-c", BRANCHE_TEMOIN);
  monte = true;

  const vTravail = versionArbre(ARBRE_TRAVAIL);
  const vProd = versionArbre(PROD);

  // T2 - a-t-on monte ce qu'on croit avoir monte ?
  const t2 = vTravail?.branche === BRANCHE_TEMOIN;
  check(
    t2,
    `TEMOIN POSITIF T2 : l'arbre de travail porte bien la branche temoin ` +
      `(lu : ${vTravail?.branche ?? "illisible"})`
  );

  // T1 - la comparaison finale peut-elle seulement distinguer quelque chose ?
  const t1 = Boolean(vTravail && vProd) && vTravail.branche !== vProd.branche;
  check(
    t1,
    `TEMOIN POSITIF T1 : les deux arbres annoncent des versions DIFFERENTES ` +
      `(travail : ${vTravail?.branche ?? "?"} / production : ${vProd?.branche ?? "?"}) ` +
      `- sans quoi l'assertion centrale serait vide`
  );

  if (!t1 || !t2) {
    console.error(
      "\nARRET : l'assertion centrale n'est PAS evaluee.\n" +
        "  Un temoin positif manque, donc « la production n'a pas bouge » ne\n" +
        "  distinguerait pas une fenetre fermee d'une mesure qui n'a rien vu."
    );
  } else {
    // ------------------------------------------------------------------
    // L'ASSERTION CENTRALE. On provoque un relevement REEL et on regarde
    // ce que la page annonce - pas ce que la sentinelle repond.
    // ------------------------------------------------------------------
    const secret = fs.readFileSync(SECRET_F, "utf8").trim();
    await fetch(`http://127.0.0.1:${PORT_SENTINELLE}/?s=${secret}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "a=redemarrer",
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });

    const servieApres = await attendreVersionServie(PORT_MOBILE);
    check(
      Boolean(servieApres),
      `la production sert encore quelque chose APRES le relevement (${servieApres ?? "rien"})`
    );
    check(
      servieApres != null && !servieApres.includes(BRANCHE_TEMOIN),
      `la production n'a PAS pris la branche temoin (sert : ${servieApres})`
    );
    check(
      servieApres === servieAvant,
      `la production sert exactement la meme version qu'avant\n` +
        `     avant : ${servieAvant}\n     apres : ${servieApres}`
    );
    check(
      vProd != null && servieApres != null && servieApres.includes(vProd.sha),
      `la version servie est bien celle de l'ARBRE DE PRODUCTION ` +
        `(${vProd?.sha ?? "?"} attendu dans « ${servieApres} »)`
    );
  }
} finally {
  // L'ARBRE DE TRAVAIL EST REMIS EN ETAT MEME SI TOUT A ECHOUE. Une branche
  // temoin oubliee serait exactement le defaut qu'on mesure ici, laisse par
  // l'instrument qui le mesure.
  if (monte) {
    try {
      gitMutant("switch", brancheDepart);
      gitMutant("branch", "-D", BRANCHE_TEMOIN);
      const revenu = git(ARBRE_TRAVAIL, "rev-parse", "--abbrev-ref", "HEAD");
      check(revenu === brancheDepart, `arbre de travail remis sur ${brancheDepart}`);
      check(
        !git(ARBRE_TRAVAIL, "branch", "--list", BRANCHE_TEMOIN),
        "branche temoin supprimee (rien d'oublie derriere l'instrument)"
      );
    } catch (e) {
      check(false, `RESTAURATION ECHOUEE - arbre de travail laisse sur ${BRANCHE_TEMOIN} : ${e.message}`);
    }
  }
}

done();
