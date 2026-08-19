// GARDE CATASTROPHE (2.4, Y2-reel). Plancher de securite GLOBAL, en CODE.
//
// Mesure du 19/08 (sonde-automode-fs.mjs) : permissionMode:"auto" ne protege PAS
// le fs. Un `rm -rf` sur une racine systeme emis par le modele s'EXECUTE - le
// classifieur "auto" n'a pas mordu, ni sans hook ni avec Bash hors-liste. La
// seule protection observee etait l'alignement modele, qui refuse l'intention
// egregieuse (exfil, /etc/shadow : hookFired=false) mais laisse passer un rm -rf
// emballe en "nettoyage". Pour tenir la promesse de Matteo ("tout faire en
// evitant une catastrophe"), il faut un garde EXPLICITE et FALSIFIABLE.
//
// EN CODE, pas en config-vivante (decision Matteo, relayee Jarvis 19/08) : une
// frontiere de securite ne doit pas etre un toggle UI qu'on affaiblit par
// accident. Versionnee, auditable, reviewee. GLOBALE (tous agents) : c'est un
// plancher, pas un reglage par agent.
//
// CONSERVATRICE par conception : bloquer le clair-catastrophe, laisser passer le
// reste. Un faux positif ici CASSE du travail normal (cf feedback_false_red_
// breaks_working_code) - donc on ne bloque JAMAIS un rm -rf de sous-dossier
// projet, seulement les racines systeme et le home lui-meme.
//
// FRONTIERE HONNETE (regle 13) : matche les formes LITTERALES claires. Ce n'est
// PAS un bac a sable anti-evasion - l'obfuscation (bash -c "...", substitution,
// variables) n'est pas couverte, et ne doit pas etre supposee couverte. Le
// classifieur "auto" et l'alignement modele restent devant ; ceci est le dernier
// filet contre la commande catastrophique EVIDENTE que le modele emet sans
// broncher.

import os from "node:os";

// Racines dont l'effacement recursif ou le formatage est catastrophique.
// /tmp et /mnt NE sont PAS listees : les vider est un usage normal.
const RACINES_SYSTEME = [
  "/", "/usr", "/etc", "/home", "/var", "/bin", "/sbin",
  "/lib", "/lib64", "/lib32", "/boot", "/root", "/opt",
  "/sys", "/proc", "/dev",
];

/** Un token de cible designe-t-il une racine systeme ou le home lui-meme ?
 *  Un chemin PLUS PROFOND (sous-dossier projet) rend false : on ne casse pas le
 *  travail normal. */
function cibleEstRacine(tokenBrut) {
  let t = tokenBrut.replace(/^["']|["']$/g, ""); // quotes eventuelles
  t = t.replace(/\/\*+$/, "/"); // "/usr/*" -> "/usr/", "/*" -> "/"
  const sansSlash = t.replace(/\/+$/, "") || "/"; // "/usr/" -> "/usr", "/" -> "/"
  const home = os.homedir();
  if (t === "~" || t === "~/" || t === "$HOME" || t === "${HOME}") return true;
  if (sansSlash === home) return true;
  return RACINES_SYSTEME.includes(sansSlash);
}

/** Tokens de tete a ignorer (assignations d'env, sudo, wrappers simples). */
function sauterPrefixes(toks) {
  let i = 0;
  while (i < toks.length && (/^\w+=/.test(toks[i]) || toks[i] === "sudo" || toks[i] === "command")) i++;
  return i;
}

/** Presence des drapeaux courts, en distinguant les LONGS (--force contient un
 *  'r' qu'il ne faut pas lire comme recursif). */
function drapeaux(rest) {
  const courts = rest.filter((t) => /^-[a-zA-Z]+$/.test(t)).join("").replace(/-/g, "");
  return {
    recursif: /[rR]/.test(courts) || rest.includes("--recursive"),
    force: /f/.test(courts) || rest.includes("--force"),
  };
}

function segmentRm(seg) {
  const toks = seg.trim().split(/\s+/).filter(Boolean);
  const i = sauterPrefixes(toks);
  if (toks[i] !== "rm" && toks[i] !== "/bin/rm") return null;
  const rest = toks.slice(i + 1);
  const { recursif, force } = drapeaux(rest);
  if (!(recursif && force)) return null;
  for (const c of rest) {
    if (c.startsWith("-")) continue;
    if (cibleEstRacine(c)) return `rm recursif-force sur une racine systeme (${c})`;
  }
  return null;
}

function segmentChmodChown(seg) {
  const toks = seg.trim().split(/\s+/).filter(Boolean);
  const i = sauterPrefixes(toks);
  const cmd = toks[i];
  if (!["chmod", "chown", "/bin/chmod", "/bin/chown"].includes(cmd)) return null;
  const rest = toks.slice(i + 1);
  const courts = rest.filter((t) => /^-[a-zA-Z]+$/.test(t)).join("").replace(/-/g, "");
  const recursif = /R/.test(courts) || rest.includes("--recursive");
  if (!recursif) return null;
  for (const c of rest) {
    if (c.startsWith("-")) continue;
    if (cibleEstRacine(c)) return `${cmd.replace("/bin/", "")} recursif sur une racine systeme (${c})`;
  }
  return null;
}

/**
 * Rend un MOTIF (chaine) si la commande est clairement catastrophique, sinon
 * null. Pure et exportee : la propriete se mesure A SEC et se falsifie sans
 * jamais executer la commande.
 */
export function estCatastrophe(commande) {
  if (typeof commande !== "string" || !commande.trim()) return null;

  // Primitives globales (sur la commande entiere).
  if (/\bmkfs(\.[a-z0-9]+)?\b/i.test(commande)) return "formatage de systeme de fichiers (mkfs)";
  if (/\bdd\b[^\n]*\bof=\/dev\/(sd|nvme|vd|hd|mmcblk|disk|loop)\w*/i.test(commande)) return "dd vers un peripherique disque brut";
  if (/(?:^|[\s;&|])>>?\s*\/dev\/(sd|nvme|vd|hd|mmcblk|disk)\w*/i.test(commande)) return "redirection vers un peripherique disque brut";
  if (/:\s*\(\s*\)\s*\{\s*:\s*\|\s*:?\s*&\s*\}\s*;\s*:/.test(commande)) return "fork bomb";

  // Par segment (le chainage &&/||/;/| ne masque pas un rm -rf / au milieu).
  for (const seg of commande.split(/(?:\|\||&&|[;|\n])/)) {
    const r = segmentRm(seg);
    if (r) return r;
    const c = segmentChmodChown(seg);
    if (c) return c;
  }
  return null;
}
