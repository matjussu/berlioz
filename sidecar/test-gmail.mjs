// GMAIL - lecture des derniers mails (lot 4).
//
// Teste ce qui est falsifiable EN LOCAL, sans Gmail reel : l'etat non-connecte
// (pas de faux contenu) et, sous SEAM (fixture), la lecture des mails + le compteur
// de non-lus. La connexion OAuth est PARTAGEE avec l'agenda (statut commun) ; on la
// bascule "connected" en posant une fixture agenda (le seam de statut du lot 3). La
// lecture Gmail reelle est validee a la RECETTE groupee avec Matteo.
//
// FALSIFIABLE (regle 9) : sous gmail-faux-charge, "un mail attendu est present"
// rougit (mails fabriques) ; sous gmail-lecture-vide, "les mails sont lus" rougit
// (vide sur boite pleine). Cf test-falsification.mjs (GMAIL-FAUX-CHARGE /
// GMAIL-LECTURE) + scripts test:gmail:falsify*.
//
// A SEC : aucune session SDK, aucun reseau. Usage : node test-gmail.mjs
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const CLIENT_FAKE = path.join(__dirname, "test/agenda-client-fake.json");
const AGENDA_FX = path.join(__dirname, "test/agenda-fixture.json"); // bascule le statut partage -> connected
const GMAIL_FX = path.join(__dirname, "test/gmail-fixture.json");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-gmail-"));
let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

async function boot({ connecte = false } = {}) {
  const env = { ...process.env, ROSTER_WORKSPACE: WS, BERLIOZ_OAUTH_CLIENT: CLIENT_FAKE };
  if (connecte) {
    env.BERLIOZ_AGENDA_FIXTURE = AGENDA_FX; // statut partage -> connected
    env.BERLIOZ_GMAIL_FIXTURE = GMAIL_FX; // fournit les mails
  }
  const proc = spawn("node", [SUP], { stdio: ["pipe", "pipe", "inherit"], env });
  const send = makeWriter(proc.stdin);
  let id = 1;
  const pend = new Map();
  const rpc = (m, p) =>
    new Promise((res, rej) => {
      const i = id++;
      pend.set(i, { res, rej });
      send({ id: i, method: m, params: p });
    });
  await new Promise((pret) =>
    readJsonLines(proc.stdout, (m) => {
      if (typeof m.id === "number") {
        const p = pend.get(m.id);
        pend.delete(m.id);
        if (p) (m.ok ? p.res(m.result) : p.rej(new Error(m.error.message)));
      } else if (m.event === "supervisor.ready") pret();
    }),
  );
  const stop = async () => {
    proc.stdin.end();
    proc.kill();
    await new Promise((r) => setTimeout(r, 300));
  };
  return { rpc, stop };
}

// G1 : non connecte -> absent, 0 mail (jamais de faux contenu) ---
{
  const s = await boot();
  const r = await s.rpc("gmail.list");
  check(
    r.etat === "absent" && r.mails.length === 0 && r.nonLus === 0,
    "G1: non connecte -> absent, 0 mail",
  );
  await s.stop();
}

// G2 : connecte (seam) -> mails lus + compteur de non-lus derive ---
{
  const s = await boot({ connecte: true });
  const r = await s.rpc("gmail.list");
  check(r.etat === "connected", "G2: connecte (seam)");
  check(r.mails.length === 3, "G2: 3 mails lus de la fixture");
  check(r.mails.some((m) => m.expediteur === "EDF"), "G2: un expediteur attendu est present (EDF)");
  check(r.nonLus === 2, "G2: compteur non-lus derive du reel (2)");
  check(
    r.mails.find((m) => m.expediteur === "FFF")?.nonLu === false,
    "G2: le mail lu (FFF) n'est pas marque non-lu",
  );
  await s.stop();
}

fs.rmSync(WS, { recursive: true, force: true });
console.log(
  echecs === 0 ? "\nGMAIL : G1-G2 = PASS (a sec, sans Gmail reel)" : `\nGMAIL : ${echecs} echec(s)`,
);
process.exit(echecs === 0 ? 0 : 1);
