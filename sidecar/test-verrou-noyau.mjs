// Vecteur VERROU TENU PAR LE NOYAU.
//
// Ce que l'ancien verrou par fichier de pid ne savait pas faire, et qui a
// coute deux incidents en deux jours :
//   - il SURVIVAIT a son proprietaire. Une fermeture non ordonnee laissait
//     le fichier en place avec un pid mort (constate les 21 et 22/07) ;
//   - la reprise reposait alors sur un test de vivacite du pid, qui MENT des
//     qu'un pid a ete reutilise par un process quelconque du systeme. Roster
//     refusait alors de demarrer en accusant un detenteur inexistant.
//
// Un nom de socket abstrait n'existe que tant que le process qui l'a lie
// existe. Le noyau le libere a sa mort, quelle qu'en soit la cause. Il n'y a
// plus d'etat a nettoyer, donc plus d'etat qui puisse survivre a l'evenement
// qu'il decrit.
//
// Usage : node test-verrou-noyau.mjs
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(ICI, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-verrou-"));
const LOCK = path.join(WS, "supervisor.lock");

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

function demarrer() {
  const p = spawn("node", [SUP], {
    stdio: ["pipe", "pipe", "ignore"],
    env: { ...process.env, ROSTER_WORKSPACE: WS },
  });
  const lignes = [];
  p.stdout.on("data", (d) => lignes.push(...String(d).split("\n").filter(Boolean)));
  return { p, lignes };
}
const fin = (p) => new Promise((r) => p.on("exit", (code) => r(code)));
/**
 * Attendre une sortie qui doit ARRIVER. Sans borne, un vecteur sabote se
 * SUSPEND au lieu de rougir : on lit alors un timeout d'outil, pas un
 * verdict. Un test doit echouer fort, jamais rester en l'air.
 */
const finBornee = (p, ms = 8000) =>
  Promise.race([fin(p), attendre(ms).then(() => "PAS DE SORTIE")]);

const vivants = [];
try {
  // ---------- N1 : le verrou fonctionne toujours ----------
  const a = demarrer();
  vivants.push(a.p);
  await attendre(2000);
  check(a.p.exitCode === null, "N1: le premier superviseur tient le verrou");

  const b = demarrer();
  vivants.push(b.p);
  const codeB = await finBornee(b.p);
  check(codeB === 2, `N1: un second est refuse (code ${codeB})`);
  const annonce = b.lignes.find((l) => l.includes("supervisor.locked"));
  check(Boolean(annonce), "N1: le refus est ANNONCE");
  check(
    annonce?.includes(String(a.p.pid)),
    `N1: le pid annonce est celui du detenteur VIVANT, qui vient de le dire lui-meme (${a.p.pid})`
  );

  // ---------- N2 : SIGKILL du detenteur, verrou repris immediatement ----------
  a.p.kill("SIGKILL");
  await fin(a.p);
  // Aucune attente de nettoyage : c'est tout l'interet. On mesure d'ailleurs
  // que la TRACE, elle, est bien restee derriere - preuve qu'elle n'est plus
  // ce qui decide.
  check(
    fs.existsSync(LOCK),
    "N2: la trace sur disque SURVIT au SIGKILL (elle n'est donc plus autoritaire)"
  );
  const trace = JSON.parse(fs.readFileSync(LOCK, "utf8"));
  check(trace.pid === a.p.pid, "N2: cette trace porte bien le pid du process mort");

  const c = demarrer();
  vivants.push(c.p);
  await attendre(2500);
  check(
    c.p.exitCode === null,
    `N2: un nouveau superviseur demarre IMMEDIATEMENT malgre la trace perimee (code ${c.p.exitCode})`
  );
  c.p.kill("SIGTERM");
  await fin(c.p);

  // ---------- N3 : le pid reutilise ne bloque plus rien ----------
  // On fabrique exactement le piege de l'ancien code : une trace portant le
  // pid d'un process VIVANT qui n'a jamais ete Roster (pid 1, toujours la).
  // L'ancien verrou concluait "detenteur vivant" et refusait de demarrer.
  fs.writeFileSync(
    LOCK,
    JSON.stringify({ pid: 1, since: new Date().toISOString() }) + "\n"
  );
  const d = demarrer();
  vivants.push(d.p);
  await attendre(2500);
  check(
    d.p.exitCode === null,
    `N3: une trace portant un pid vivant ETRANGER n'empeche plus le demarrage (code ${d.p.exitCode})`
  );
  d.p.kill("SIGTERM");
  await fin(d.p);

  // ---------- N4 : le compteur sait dire non ----------
  // Sans ce controle, N2 et N3 passeraient au vert meme si le verrou
  // n'existait plus du tout. On verifie qu'il refuse encore quand il doit.
  const e = demarrer();
  vivants.push(e.p);
  await attendre(2000);
  const f = demarrer();
  vivants.push(f.p);
  const codeF = await finBornee(f.p);
  check(codeF === 2, `N4: le verrou refuse toujours un doublon (code ${codeF})`);
  e.p.kill("SIGTERM");
  await fin(e.p);
} finally {
  for (const p of vivants) {
    try {
      p.kill("SIGKILL");
    } catch {
      /* deja mort */
    }
  }
  fs.rmSync(WS, { recursive: true, force: true });
}

console.log(echecs === 0 ? "\nTOUT VERT" : `\n${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
