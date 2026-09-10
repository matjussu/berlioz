// DIAGNOSTIC LIVE DE L'OUVERTURE (ordre 2026-09-10-1908, apres l'echec de recette).
//
// POURQUOI CE FICHIER EXISTE. Deux fois de suite, la suite headless etait verte
// et l'application reelle a dit non. La mesure du 10/09 qui avait fonde le choix
// « le moteur ouvre » a ete prise EN ISOLE : c'est moi qui lancais powershell
// depuis un shell WSL, avec un repertoire courant force sur C:. Le moteur, lui,
// spawne powershell depuis un node dont le repertoire courant est le depot, donc
// sur le PARTAGE WSL. Ce n'est pas le meme contexte, et je le savais : c'est ma
// propre mesure du 18/08 (« powershell lance depuis WSL herite d'un cwd sur le
// partage WSL ») que je n'ai pas reportee sur ce cas.
//
// Ce script reproduit donc le chemin EXACT du moteur - node, cwd du depot,
// spawn powershell, Start-Process par variable d'environnement - et il exige un
// TEMOIN QUI MESURE CE QUE MATTEO VOIT : l'inventaire des fenetres visibles cote
// Windows, avec releve baseline AVANT.
//
// Il n'ouvre RIEN d'autre qu'un fichier temoin cree pour l'occasion, et il dit
// quoi refermer. Il ne touche pas au moteur de production.
//
// Usage : node verify/diagnostic-ouverture-live.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

const SCRIPT_INV = "/tmp/diag-inventaire.ps1";
const STAMP = new Date().toISOString().replace(/\D/g, "").slice(8, 14);
const MOTIF = `temoinouv${STAMP}`;

fs.writeFileSync(
  SCRIPT_INV,
  "\uFEFF" +
    `Add-Type @'
using System;using System.Text;using System.Runtime.InteropServices;
public class W {
 [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc f, IntPtr p);
 public delegate bool EnumWindowsProc(IntPtr h, IntPtr l);
 [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder t, int n);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 public static System.Collections.Generic.List<string> List() {
  var r = new System.Collections.Generic.List<string>();
  EnumWindows(delegate(IntPtr h, IntPtr l) {
   if (IsWindowVisible(h)) { var sb=new StringBuilder(256); GetWindowText(h,sb,256);
     if (sb.Length>0) r.Add(sb.ToString()); }
   return true; }, IntPtr.Zero);
  return r; } }
'@
[W]::List() | ForEach-Object { Write-Output $_ }
`,
);

function inventaire() {
  const win = execFileSync("wslpath", ["-w", SCRIPT_INV], { encoding: "utf8" }).trim();
  const r = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", win], {
    encoding: "latin1",
    maxBuffer: 4 * 1024 * 1024,
  });
  return String(r.stdout ?? "").split(/\r?\n/).filter(Boolean);
}

const porteLeMotif = (liste) => liste.filter((t) => t.toLowerCase().includes(MOTIF));

// ---------------------------------------------------------------------------
console.log(`motif temoin : ${MOTIF}`);
console.log(`cwd de ce process (comme le moteur) : ${process.cwd()}`);

// --- decor : un projet REEL avec un asset au nom unique ---
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "diag-ouv-ws-"));
const REPO = fs.mkdtempSync(path.join(os.homedir(), ".diag-ouv-repo-"));
fs.mkdirSync(path.join(WS, "projects", "diag"), { recursive: true });
fs.writeFileSync(
  path.join(WS, "projects", "diag", "project.json"),
  JSON.stringify({ slug: "diag", name: "Diag", repos: [REPO] }),
);
const CIBLE = path.join(REPO, `${MOTIF}.txt`);
fs.writeFileSync(CIBLE, `temoin d'ouverture ${MOTIF}\n`);

// --- SONDE 0 : le repertoire courant que le powershell SPAWNE PAR NODE herite ---
const cwdHerite = spawnSync(
  "powershell.exe",
  ["-NoProfile", "-NonInteractive", "-Command", "[System.IO.Directory]::GetCurrentDirectory()"],
  { encoding: "utf8" },
);
console.log(`\n[S0] cwd herite par le powershell spawne depuis node : ${String(cwdHerite.stdout).trim()}`);
console.log(`     stderr : ${String(cwdHerite.stderr).trim().slice(0, 200) || "(vide)"}`);

// --- SONDE 1 : wslpath -w dans CE contexte ---
const traduit = execFileSync("wslpath", ["-w", CIBLE], { encoding: "utf8" }).trim();
console.log(`\n[S1] wslpath -w rend : ${traduit}`);

// --- SONDE 2 : la commande EXACTE du moteur, mais avec sa sortie CAPTUREE ---
// Le moteur la lance en `stdio: "ignore"` : s'il y a une erreur, personne ne la
// voit. C'est precisement ce qu'on veut regarder ici.
console.log(`\n[S2] la commande exacte du moteur, sortie capturee :`);
const r2 = spawnSync(
  "powershell.exe",
  ["-NoProfile", "-NonInteractive", "-Command", "Start-Process -FilePath $env:OPEN_RS_TARGET"],
  { encoding: "utf8", env: { ...process.env, OPEN_RS_TARGET: traduit } },
);
console.log(`     exit   : ${r2.status}`);
console.log(`     stdout : ${String(r2.stdout).trim().slice(0, 300) || "(vide)"}`);
console.log(`     stderr : ${String(r2.stderr).trim().slice(0, 600) || "(vide)"}`);

// --- TEMOIN : une fenetre porte-t-elle le nom du fichier ? ---
const avant = inventaire();
console.log(`\n[TEMOIN] instrument : ${avant.length} fenetre(s) visibles relevees (s'il rend 0, il est aveugle)`);
console.log(`[TEMOIN] baseline (doit etre vide) : ${JSON.stringify(porteLeMotif(avant))}`);

const { ouvrirAssetNatif } = await import("../sidecar/src/projects/apercu.mjs");
console.log(`\n[S3] appel de la VRAIE fonction du moteur, sans doublure :`);
const res = await ouvrirAssetNatif(WS, "diag", CIBLE); // le verbe est ASYNC : il attend son issue
console.log(`     retour : ${JSON.stringify(res)}`);

await new Promise((r) => setTimeout(r, 6000));
const apres = inventaire();
const trouvees = porteLeMotif(apres);
console.log(`\n[TEMOIN] apres appel : ${JSON.stringify(trouvees)}`);
console.log(
  trouvees.length > 0
    ? `\nVERDICT : la fenetre EST arrivee -> l'ouverture marche depuis le contexte du moteur.`
    : `\nVERDICT : AUCUNE fenetre -> le moteur croit avoir reussi (retour ok) et RIEN ne s'ouvre.`,
);
console.log(`\nA refermer a la main s'il y a lieu : une fenetre portant "${MOTIF}".`);
console.log(`Decor a nettoyer : ${WS} et ${REPO}`);
