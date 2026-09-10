// QUEL MECANISME FAIT REELLEMENT TRAVERSER LE CHEMIN, WSL -> WINDOWS ?
//
// Mesure du 10/09 (diagnostic-ouverture-live) : `Start-Process -FilePath
// $env:OPEN_RS_TARGET` rend « L'argument est Null ou vide ». Une variable
// d'environnement posee par un node LINUX n'atteint PAS un process WINDOWS -
// seul ce que `WSLENV` declare traverse la frontiere. La crate `open` peut se
// permettre cette forme parce qu'elle tourne DEJA cote Windows ; je l'ai copiee
// depuis l'autre cote de la frontiere, et la copie a perdu ce qui la faisait
// marcher.
//
// Ce script compare trois candidats sur le MEME chemin d'execution que le
// moteur, chacun avec SON fichier temoin, et exige l'inventaire des fenetres.
// Chaque candidat doit aussi rester sans INJECTION : le chemin ne doit jamais
// devenir de la commande.
//
// Usage : node verify/diagnostic-passage-chemin.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

const STAMP = new Date().toISOString().replace(/\D/g, "").slice(8, 14);
const REPO = fs.mkdtempSync(path.join(os.homedir(), ".diag-pass-"));
const SCRIPT_INV = "/tmp/diag-inventaire.ps1";

function inventaire() {
  const win = execFileSync("wslpath", ["-w", SCRIPT_INV], { encoding: "utf8" }).trim();
  const r = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", win], {
    encoding: "latin1",
    maxBuffer: 4 * 1024 * 1024,
  });
  return String(r.stdout ?? "").split(/\r?\n/).filter(Boolean);
}

// Le script d'ouverture par PARAMETRE : le chemin arrive lie a `-Cible`, il
// n'est jamais evalue comme du code.
const SCRIPT_OUV = "/tmp/diag-ouvrir.ps1";
fs.writeFileSync(
  SCRIPT_OUV,
  "﻿" + "param([Parameter(Mandatory=$true)][string]$Cible)\nStart-Process -FilePath $Cible\n",
);
const SCRIPT_OUV_WIN = execFileSync("wslpath", ["-w", SCRIPT_OUV], { encoding: "utf8" }).trim();

const candidats = [
  {
    nom: "A_env_seul",
    detail: "ce que fait le moteur AUJOURD'HUI : env OPEN_RS_TARGET, sans WSLENV",
    lancer: (cibleWin, env) =>
      spawnSync(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-Command", "Start-Process -FilePath $env:OPEN_RS_TARGET"],
        { encoding: "utf8", env: { ...env, OPEN_RS_TARGET: cibleWin } },
      ),
  },
  {
    nom: "B_env_plus_wslenv",
    detail: "meme forme, mais WSLENV declare la variable pour qu'elle traverse",
    lancer: (cibleWin, env) =>
      spawnSync(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-Command", "Start-Process -FilePath $env:OPEN_RS_TARGET"],
        {
          encoding: "utf8",
          env: { ...env, OPEN_RS_TARGET: cibleWin, WSLENV: `${env.WSLENV ? env.WSLENV + ":" : ""}OPEN_RS_TARGET` },
        },
      ),
  },
  {
    nom: "C_parametre_ps1",
    detail: "le chemin est un PARAMETRE lie d'un .ps1, jamais du code",
    lancer: (cibleWin, env) =>
      spawnSync(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", SCRIPT_OUV_WIN, "-Cible", cibleWin],
        { encoding: "utf8", env },
      ),
  },
];

console.log(`cwd (comme le moteur) : ${process.cwd()}`);
const avant = inventaire();
console.log(`[TEMOIN] instrument : ${avant.length} fenetre(s) relevees (0 = aveugle)\n`);

const resultats = [];
for (const c of candidats) {
  const motif = `pass${c.nom.replace(/_/g, "")}${STAMP}`;
  const cible = path.join(REPO, `${motif}.txt`);
  fs.writeFileSync(cible, `temoin ${motif}\n`);
  const cibleWin = execFileSync("wslpath", ["-w", cible], { encoding: "utf8" }).trim();

  const r = c.lancer(cibleWin, process.env);
  console.log(`### ${c.nom} - ${c.detail}`);
  console.log(`    exit   : ${r.status}`);
  console.log(`    stderr : ${String(r.stderr ?? "").trim().slice(0, 220) || "(vide)"}`);
  resultats.push({ nom: c.nom, motif, exit: r.status });
}

await new Promise((r) => setTimeout(r, 7000));
const apres = inventaire();

console.log(`\n=== TEMOIN FENETRE, par candidat ===`);
for (const r of resultats) {
  const vues = apres.filter((t) => t.toLowerCase().includes(r.motif.toLowerCase()));
  console.log(`  ${r.nom.padEnd(20)} exit=${String(r.exit).padEnd(5)} fenetre : ${vues.length ? "OUI -> " + vues[0] : "AUCUNE"}`);
}
console.log(`\nDecor a nettoyer : ${REPO}`);
console.log(`Refermer les fenetres portant "pass...${STAMP}".`);
