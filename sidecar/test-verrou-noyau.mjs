// Vecteur VERROU SINGLE-INSTANCE, PAR SOCKET DE FICHIER (portable).
//
// (Nom de fichier conserve pour continuite - il s'appelait "noyau" du temps ou
// le verrou etait un socket ABSTRAIT libere par le noyau. Ce mecanisme etait
// Linux-only : `listen` sur un nom a NUL de tete echoue sur macOS. Portage
// macOS v1, lot 2, spec Jarvis du 22/09/2026 : le verrou est desormais un
// socket de FICHIER, `<workspace>/supervisor.sock`, portable partout.)
//
// Ce que le fichier de pid ne savait pas faire (deux incidents les 21-22/07) :
// il survivait a son proprietaire avec un pid mort, et la reprise reposait sur
// un test de vivacite du pid, qui MENT des qu'un pid est reutilise. On ne decide
// donc jamais sur le contenu d'un fichier - le detenteur repond lui-meme son pid
// par le socket.
//
// Un socket de fichier, LUI AUSSI, survit a un crash (le fichier reste). C'est
// le prix du portage, et on le paie a l'acquisition : sur EADDRINUSE, on
// distingue un detenteur VIVANT (il repond -> on refuse) d'un ORPHELIN (personne
// ne repond -> on unlink et on reprend). A la sortie ordonnee, on retire le
// socket. Ce vecteur prouve les trois temoins de l'ordre, chacun avec son temoin
// positif sur le meme run :
//   (a) double lancement sur le meme workspace -> le second sort en 2 avec le
//       pid du premier ;
//   (b) socket orphelin (present, personne n'ecoute) -> le lancement suivant
//       reussit et remplace le fichier ;
//   (c) apres un arret propre, le socket n'existe plus.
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
const SOCK = path.join(WS, "supervisor.sock");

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
// Resout IMMEDIATEMENT si le process est deja sorti : sinon, sous sabotage, un
// enfant qui sort tot (refuse en 2) ferait attendre un evenement 'exit' deja
// passe -> await suspendu, top-level await non tenu (Node sort en 13), et le
// finally de nettoyage saute. Un test doit rougir vite et nettoyer, jamais rester en l'air.
const fin = (p) =>
  new Promise((r) => {
    if (p.exitCode !== null || p.signalCode !== null) return r(p.exitCode);
    p.on("exit", (code) => r(code));
  });
/**
 * Attendre une sortie qui doit ARRIVER. Sans borne, un vecteur sabote se
 * SUSPEND au lieu de rougir : on lit alors un timeout d'outil, pas un
 * verdict. Un test doit echouer fort, jamais rester en l'air.
 */
const finBornee = (p, ms = 8000) =>
  Promise.race([fin(p), attendre(ms).then(() => "PAS DE SORTIE")]);

const vivants = [];
try {
  // ---------- (a) DOUBLE LANCEMENT : le second est refuse en 2, pid du premier -
  const a = demarrer();
  vivants.push(a.p);
  await attendre(2000);
  check(a.p.exitCode === null, "a: le premier superviseur tient le verrou");
  // Temoin positif : le verrou EST un socket de fichier, present tant qu'il tient.
  check(fs.existsSync(SOCK), "a (temoin): le socket de fichier est bien pose pendant qu'il tient");

  const b = demarrer();
  vivants.push(b.p);
  const codeB = await finBornee(b.p);
  check(codeB === 2, `a: un second lancement est refuse (code ${codeB})`);
  const annonce = b.lignes.find((l) => l.includes("supervisor.locked"));
  check(Boolean(annonce), "a: le refus est ANNONCE (supervisor.locked)");
  check(
    annonce?.includes(String(a.p.pid)),
    `a: le pid annonce est celui du detenteur VIVANT, qui vient de le dire lui-meme (${a.p.pid})`
  );

  // ---------- (b) SOCKET ORPHELIN : SIGKILL du detenteur, reprise au lancement -
  a.p.kill("SIGKILL");
  await fin(a.p);
  // Temoin positif de (b) : il y a bien un ORPHELIN a reprendre. Le fichier
  // socket ET la trace survivent au SIGKILL (le noyau ne nettoie plus rien pour
  // nous - c'est tout le prix du portage). La trace, elle, n'est de toute facon
  // jamais autoritaire.
  check(fs.existsSync(SOCK), "b (temoin): le socket ORPHELIN survit au SIGKILL - il y a bien qqch a reprendre");
  check(fs.existsSync(LOCK), "b (temoin): la trace sur disque survit aussi (elle n'est donc pas autoritaire)");
  const trace = JSON.parse(fs.readFileSync(LOCK, "utf8"));
  check(trace.pid === a.p.pid, "b (temoin): cette trace porte bien le pid du process mort");

  const c = demarrer();
  vivants.push(c.p);
  await attendre(2500);
  check(
    c.p.exitCode === null,
    `b: un nouveau superviseur REPREND le socket orphelin et demarre (code ${c.p.exitCode})`
  );

  // ---------- (c) ARRET PROPRE : le socket de fichier disparait ----------
  // Temoin positif : pendant que C tient le verrou, le socket est present.
  check(fs.existsSync(SOCK), "c (temoin): pendant que C tient le verrou, le socket est present");
  c.p.kill("SIGTERM");
  await fin(c.p);
  check(!fs.existsSync(SOCK), "c: apres une sortie propre (SIGTERM), le socket de fichier a disparu");
  check(!fs.existsSync(LOCK), "c: la trace lisible est relachee elle aussi a la sortie propre");

  // ---------- (d) La TRACE n'est jamais consultee pour decider ----------
  // On fabrique exactement le piege de l'ancien code par fichier de pid : une
  // trace portant le pid d'un process VIVANT qui n'a jamais ete Roster (pid 1,
  // toujours la). L'ancien verrou concluait "detenteur vivant" et refusait de
  // demarrer. Le verrou par socket, lui, ne lit pas ce fichier.
  fs.writeFileSync(
    LOCK,
    JSON.stringify({ pid: 1, since: new Date().toISOString() }) + "\n"
  );
  const d = demarrer();
  vivants.push(d.p);
  await attendre(2500);
  check(
    d.p.exitCode === null,
    `d: une trace portant un pid vivant ETRANGER n'empeche pas le demarrage (code ${d.p.exitCode})`
  );
  d.p.kill("SIGTERM");
  await fin(d.p);

  // ---------- (e) TEMOIN POSITIF GLOBAL : le verrou refuse encore un doublon -
  // Sans ce controle, (b) et (d) passeraient au vert meme si le verrou avait
  // disparu (n'importe quel demarrage reussirait). On verifie qu'il mord encore.
  const e = demarrer();
  vivants.push(e.p);
  await attendre(2000);
  const f = demarrer();
  vivants.push(f.p);
  const codeF = await finBornee(f.p);
  check(codeF === 2, `e (temoin): le verrou refuse toujours un doublon (code ${codeF})`);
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
