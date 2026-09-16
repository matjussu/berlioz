// GARANTIE regle 9 - JOURNAL DU MOTEUR SUR DISQUE (ordre 2026-09-16-1350, PR 1).
//
// Propriete protegee : une mort du moteur laisse sa cause sur le disque. Le
// 16/09 le moteur est mort deux fois sans une ligne (analyse Jarvis, vault
// Berlioz-Analyse-Plantages-Moteur-2026-09-16) ; ce vecteur provoque les deux
// morts qu'on veut lire et exige de les trouver dans
// <WORKSPACE>/logs/moteur-<date>.log.
//
// Trois scenarios, vrai pont + vrai superviseur, workspace temporaire, port libre,
// demons partages pointes vers un binaire absent (comme verify/pont-de-test.mjs) :
//   A. rejet non gere dans le SUPERVISEUR (ROSTER_TEST_PROVOQUER=rejet-superviseur)
//      A1 filet : la ligne FATAL unhandledRejection du superviseur, avec sa pile ;
//      A2 tee : la pile imprimee par Node sur le stderr du superviseur, recopiee
//         par le pont ;
//      A3 le pont ecrit la sortie du superviseur avec son code.
//   B. rejet non gere dans le PONT (ROSTER_TEST_PROVOQUER=rejet-pont)
//      B1 filet : la ligne FATAL unhandledRejection du pont, avec sa pile ;
//      B2 le superviseur ne survit pas a son pont (pas d'orphelin).
//   C. TEMOIN NEGATIF : l'arret propre de la prod (le client desktop part, le
//      watchdog du pont arrete le superviseur) n'ecrit AUCUNE ligne FATAL. Sans
//      lui, « la ligne FATAL existe » pourrait etre vraie de toute sortie.
//      Pas un SIGTERM du pont seul : mesure du 16/09 (premier run de ce vecteur),
//      le superviseur prive de son pont meurt alors sur un EPIPE non gere
//      (protocol.mjs, write) et ecrit legitimement une ligne FATAL.
//
// Chaque scenario verifie d'abord que le journal a ete ecrit (ligne de demarrage)
// et que la mort a eu lieu (code de sortie) : un rouge doit dire QUOI manque.
//
// FALSIFICATION :
//   ROSTER_SABOTAGE=journal-moteur-sans-filet -> A1 et B1 rougissent (A2 reste vert :
//     Node imprime toujours la pile sur stderr, le tee la recopie) ;
//   ROSTER_SABOTAGE=journal-moteur-sans-tee   -> A2 rougit (A1 reste vert : le
//     superviseur ecrit lui-meme sa ligne FATAL).
//
// Usage : node sidecar/test-journal-moteur.mjs   (sort en 1 au premier rouge compte)

import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEVBRIDGE = path.join(__dirname, "src/dev-bridge.mjs");
const BINAIRE_ABSENT = "/nonexistent/berlioz-test-journal-aucun-daemon";
const PORTS_PROD = new Set([8790, 8792, 9800, 9810]);

let rouges = 0;
function verifier(nom, ok, detail = "") {
  console.log(`${ok ? "OK  " : "FAIL"} ${nom}${detail ? ` - ${detail}` : ""}`);
  if (!ok) rouges++;
}

function portLibre() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => (PORTS_PROD.has(port) ? portLibre().then(resolve, reject) : resolve(port)));
    });
  });
}

function lireJournal(ws) {
  const dossier = path.join(ws, "logs");
  if (!fs.existsSync(dossier)) return "";
  return fs
    .readdirSync(dossier)
    .filter((f) => /^moteur-\d{4}-\d{2}-\d{2}\.log$/.test(f))
    .sort()
    .map((f) => fs.readFileSync(path.join(dossier, f), "utf8"))
    .join("");
}

function vivant(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

const espaces = [];
async function lancerPont({ provoquer = null, nom, env: envEnPlus = {} }) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), `berlioz-journal-${nom}-`));
  espaces.push(ws);
  const port = await portLibre();
  const env = {
    ...process.env,
    ROSTER_WORKSPACE: ws,
    ROSTER_BRIDGE_PORT: String(port),
    ROSTER_BRIDGE_HOST: "127.0.0.1",
    ROSTER_QMD_BIN: BINAIRE_ABSENT,
    ROSTER_MCP_PROXY_BIN: BINAIRE_ABSENT,
    ...envEnPlus,
  };
  delete env.ROSTER_TEST_PROVOQUER;
  if (provoquer) env.ROSTER_TEST_PROVOQUER = provoquer;
  const proc = spawn(process.execPath, [DEVBRIDGE], { stdio: ["ignore", "ignore", "pipe"], env });
  let stderr = "";
  proc.stderr.on("data", (d) => (stderr += d));
  const sortie = new Promise((resolve) => proc.on("exit", (code, signal) => resolve({ code, signal })));
  return { ws, port, proc, sortie, stderr: () => stderr };
}

function attendre(promesse, ms, quoi) {
  return Promise.race([
    promesse,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`delai depasse : ${quoi}`)), ms)),
  ]);
}

async function attendreDansJournal(ws, motif, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (motif.test(lireJournal(ws))) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

// La ligne « sortie du superviseur » part DANS son handler exit, avant que le
// processus ait disparu : mesure du 16/09, B2 lu juste apres cette ligne a vu un
// PID encore vivant qui etait mort l'instant d'apres. On attend la disparition.
async function mortDansLeDelai(pid, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (!vivant(pid)) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return !vivant(pid);
}

const pidSuperviseurDe = (journal) => Number(journal.match(/\[superviseur (\d+)\] demarrage du superviseur/)?.[1]) || null;

console.log(`ROSTER_SABOTAGE=${process.env.ROSTER_SABOTAGE ?? "(aucun)"}\n`);

// ---- A. rejet non gere dans le superviseur ----
{
  console.log("A. rejet non gere dans le superviseur");
  const p = await lancerPont({ provoquer: "rejet-superviseur", nom: "a" });
  let fin;
  try {
    fin = await attendre(p.sortie, 30_000, "sortie du pont apres le rejet du superviseur");
  } catch (e) {
    p.proc.kill("SIGKILL");
    fin = { code: null, signal: "timeout" };
    console.log(`     ${e.message}`);
  }
  const j = lireJournal(p.ws);
  verifier("A0 temoin : journal ecrit (demarrage du pont et du superviseur)", /\[pont \d+\] demarrage du pont/.test(j) && /\[superviseur \d+\] demarrage du superviseur/.test(j));
  verifier("A0 temoin : le moteur est bien mort (pont sorti en 1)", fin.code === 1, `code ${fin.code} signal ${fin.signal}`);
  verifier(
    "A1 filet : FATAL unhandledRejection du superviseur, avec sa pile",
    /\[superviseur \d+\] FATAL unhandledRejection : Error: rejet provoque par ROSTER_TEST_PROVOQUER=rejet-superviseur\n +at /.test(j)
  );
  verifier(
    "A2 tee : la pile imprimee par Node sur le stderr du superviseur est dans le journal",
    /\[pont \d+\] sup stderr: .*rejet provoque par ROSTER_TEST_PROVOQUER=rejet-superviseur/.test(j) &&
      /\[pont \d+\] sup stderr: +at /.test(j)
  );
  verifier("A3 le pont ecrit la sortie du superviseur et son code", /\[pont \d+\] \[dev-bridge\] supervisor exit 1\n/.test(j));
  if (rouges) console.log(`\n--- journal A (${p.ws}) ---\n${j}---`);
}

// ---- B. rejet non gere dans le pont ----
{
  console.log("\nB. rejet non gere dans le pont");
  const avant = rouges;
  const p = await lancerPont({ provoquer: "rejet-pont", nom: "b" });
  let fin;
  try {
    fin = await attendre(p.sortie, 30_000, "sortie du pont apres son propre rejet");
  } catch (e) {
    p.proc.kill("SIGKILL");
    fin = { code: null, signal: "timeout" };
    console.log(`     ${e.message}`);
  }
  // Prive de son pont, le superviseur meurt (mesure du 16/09 : sur un EPIPE en
  // ecrivant stdout, ou a la fin de stdin selon l'instant) : on attend sa ligne.
  await attendreDansJournal(p.ws, /sortie du superviseur, code/, 5_000);
  const j = lireJournal(p.ws);
  const pidSup = pidSuperviseurDe(j);
  verifier("B0 temoin : journal ecrit (demarrage du pont et du superviseur)", /\[pont \d+\] demarrage du pont/.test(j) && pidSup !== null);
  verifier("B0 temoin : le pont est bien mort (sorti en 1)", fin.code === 1, `code ${fin.code} signal ${fin.signal}`);
  verifier(
    "B1 filet : FATAL unhandledRejection du pont, avec sa pile",
    /\[pont \d+\] FATAL unhandledRejection : Error: rejet provoque par ROSTER_TEST_PROVOQUER=rejet-pont\n +at /.test(j)
  );
  verifier("B2 le superviseur ne survit pas a son pont", pidSup !== null && (await mortDansLeDelai(pidSup, 5_000)), `pid ${pidSup}`);
  if (pidSup && vivant(pidSup)) process.kill(pidSup, "SIGTERM");
  if (rouges > avant) console.log(`\n--- journal B (${p.ws}) ---\n${j}---`);
}

// ---- C. temoin negatif : arret propre par le watchdog ----
{
  console.log("\nC. temoin negatif : le client part, le watchdog arrete le moteur");
  const avant = rouges;
  const p = await lancerPont({ nom: "c", env: { ROSTER_WATCHDOG_GRACE_MS: "300" } });
  // Le ready est lu par la WebSocket, comme l'app le lit, et PAS dans le journal :
  // sous le levier journal-moteur-sans-tee, ce temoin rougissait sur le defaut
  // d'un autre (mesure du 16/09), alors qu'il ne doit juger que le demarrage.
  const client = await attendre(
    (async () => {
      for (;;) {
        try {
          return await new Promise((resolve, reject) => {
            const c = new WebSocket(`ws://127.0.0.1:${p.port}`);
            c.on("message", (d) => {
              if (String(d).includes('"event":"supervisor.ready"')) resolve(c);
            });
            c.on("error", reject);
          });
        } catch {
          await new Promise((r) => setTimeout(r, 100)); // pont pas encore a l'ecoute
        }
      }
    })(),
    30_000,
    "supervisor.ready recu par un client WebSocket"
  ).catch((e) => {
    console.log(`     ${e.message}`);
    return null;
  });
  verifier("C0 temoin : un client WebSocket a recu supervisor.ready", client !== null);
  client?.close();
  const fin = await attendre(p.sortie, 15_000, "arret du moteur par le watchdog").catch((e) => {
    console.log(`     ${e.message}`);
    p.proc.kill("SIGKILL");
    return { code: null, signal: "timeout" };
  });
  await attendreDansJournal(p.ws, /sortie du superviseur, code/, 5_000);
  const j = lireJournal(p.ws);
  verifier(
    "C0 temoin : arret par le watchdog, pont sorti en 0",
    fin.code === 0 && /watchdog : client desktop parti/.test(j),
    `code ${fin.code} signal ${fin.signal}`
  );
  verifier("C1 aucune ligne FATAL sur l'arret propre", !/FATAL/.test(j));
  const pidSup = pidSuperviseurDe(j);
  if (pidSup && vivant(pidSup)) process.kill(pidSup, "SIGTERM");
  if (rouges > avant) console.log(`\n--- journal C (${p.ws}) ---\n${j}---`);
}

// Espaces temporaires retires seulement sur un run vert : un rouge les garde pour
// qu'on relise le journal (leurs chemins sont imprimes avec lui).
if (rouges === 0) for (const ws of espaces) fs.rmSync(ws, { recursive: true, force: true });

console.log(`\n${rouges === 0 ? "VERT" : `ROUGE : ${rouges} verification(s)`}`);
process.exit(rouges === 0 ? 0 : 1);
