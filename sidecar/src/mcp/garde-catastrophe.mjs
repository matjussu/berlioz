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

// ---- WINDOWS / POWERSHELL (ajoute le 07/09 apres audit Jarvis du Lot 2 poste).
//
// Mesure (07/09 12h25, estCatastrophe d'avant ce correctif) : "Remove-Item
// -Recurse -Force C:\", "rm -r -fo C:\Users", "Format-Volume -DriveLetter C",
// "Clear-Disk -Number 0", "diskpart", "del /s /q C:\*", "rd /s /q C:\" -> TOUS
// PASSE. Le garde ne connaissait que les formes Linux, alors que poste_shell
// execute du PowerShell et poste_lancer un subprocess shell : le "plancher gard
// sur poste_shell" etait AFFIRME sans etre tenu (regle 13, cas baseline.mjs).
// Meme philosophie CONSERVATRICE : seulement les racines de lecteur (X:\, X:),
// X:\Users, X:\Windows, le profil utilisateur - JAMAIS un sous-dossier projet
// (un "Remove-Item -Recurse .\build" doit PASSER).

/** Cible Windows : racine de lecteur, dossier systeme de tete, ou profil. Un
 *  chemin plus profond (sous-dossier) rend false : on ne casse pas le travail. */
function cibleEstRacineWindows(tokenBrut) {
  let t = tokenBrut.replace(/^["']|["']$/g, "");
  t = t.replace(/\\?\*+$/, ""); // "C:\*" -> "C:", "C:\Users\*" -> "C:\Users"
  if (/^%userprofile%$/i.test(t) || /^\$env:userprofile$/i.test(t) || /^\$home$/i.test(t) || t === "~") return true;
  const s = t.replace(/\\+$/, ""); // enleve les backslash de fin ("C:\" -> "C:")
  if (/^[A-Za-z]:$/.test(s)) return true; // C: ou C:\
  if (/^[A-Za-z]:\\Users$/i.test(s)) return true; // C:\Users
  if (/^[A-Za-z]:\\Windows$/i.test(s)) return true; // C:\Windows
  if (/^[A-Za-z]:\\Users\\[^\\]+$/i.test(s)) return true; // C:\Users\<profil> lui-meme
  return false;
}

/** Saute les enveloppes de shell Windows (cmd /c, powershell -Command, env). */
function sauterPrefixesWin(toks) {
  const WRAP = new Set(["cmd", "cmd.exe", "powershell", "powershell.exe", "pwsh", "pwsh.exe", "command"]);
  let i = 0;
  while (i < toks.length) {
    const t = toks[i].toLowerCase();
    if (/^\w+=/.test(toks[i]) || t === "sudo") { i++; continue; }
    if (WRAP.has(t)) {
      i++;
      while (i < toks.length && (toks[i].startsWith("/") || toks[i].startsWith("-"))) i++;
      continue;
    }
    break;
  }
  return i;
}

/** Suppression recursive Windows (PowerShell Remove-Item/alias, ou cmd del/rd)
 *  visant une racine -> catastrophe. Recursif = -Recurse/-r (PS) ou /s (cmd). */
function segmentWindowsSuppr(seg) {
  const toks = seg.trim().split(/\s+/).filter(Boolean);
  const i = sauterPrefixesWin(toks);
  const cmd = (toks[i] || "").toLowerCase().replace(/\.exe$/, "");
  const SUPPR = new Set(["remove-item", "rm", "ri", "rmdir", "rd", "del", "erase"]);
  if (!SUPPR.has(cmd)) return null;
  const rest = toks.slice(i + 1);
  const recursif = rest.some((t) => /^-(r|rec|recurse)$/i.test(t) || /^-recurse:/i.test(t) || t.toLowerCase() === "/s");
  if (!recursif) return null;
  for (let k = 0; k < rest.length; k++) {
    let t = rest[k];
    if (/^-(path|literalpath)$/i.test(t)) { t = rest[++k]; if (t == null) break; }
    else if (t.startsWith("-") || t.startsWith("/")) continue;
    if (cibleEstRacineWindows(t)) return `suppression recursive Windows sur une racine (${t})`;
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

  // Primitives globales (sur la commande entiere) - Linux.
  if (/\bmkfs(\.[a-z0-9]+)?\b/i.test(commande)) return "formatage de systeme de fichiers (mkfs)";
  if (/\bdd\b[^\n]*\bof=\/dev\/(sd|nvme|vd|hd|mmcblk|disk|loop)\w*/i.test(commande)) return "dd vers un peripherique disque brut";
  if (/(?:^|[\s;&|])>>?\s*\/dev\/(sd|nvme|vd|hd|mmcblk|disk)\w*/i.test(commande)) return "redirection vers un peripherique disque brut";
  if (/:\s*\(\s*\)\s*\{\s*:\s*\|\s*:?\s*&\s*\}\s*;\s*:/.test(commande)) return "fork bomb";

  // Primitives globales - Windows (destruction de disque/volume/partition).
  if (/\bFormat-Volume\b/i.test(commande)) return "Format-Volume (formatage de volume)";
  if (/\bClear-Disk\b/i.test(commande)) return "Clear-Disk (effacement de disque)";
  if (/\bInitialize-Disk\b/i.test(commande)) return "Initialize-Disk (reinitialisation de disque)";
  if (/\bdiskpart\b/i.test(commande)) return "diskpart (partitionnement disque)";
  if (/(?:^|[\s;&|])format(?:\.com)?\s+[A-Za-z]:/i.test(commande)) return "format d'un lecteur";
  if (/\bcipher\b[^\n]*\/w:?\s*[A-Za-z]:\\?(?=\s|$|\*)/i.test(commande)) return "cipher /w sur une racine de lecteur";

  // Par segment (le chainage &&/||/;/| ne masque pas une commande au milieu).
  for (const seg of commande.split(/(?:\|\||&&|[;|\n])/)) {
    const r = segmentRm(seg);
    if (r) return r;
    const c = segmentChmodChown(seg);
    if (c) return c;
    const w = segmentWindowsSuppr(seg);
    if (w) return w;
  }
  return null;
}
