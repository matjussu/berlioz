// NOTES DE L'ACCUEIL - persistance locale (lot 2, tableau de bord).
//
// Ce que ce test garde : le bloc Notes est fonctionnel (ajout, bascule,
// suppression, compteur reel) ET persistant - une note ajoutee survit au
// redemarrage de Roster, exactement comme la vue mobile. Meme patron que
// test-mobile-persistance : superviseur spawn sur un workspace jetable, reboot
// sur le MEME workspace.
//
// FALSIFIABLE (regle 9). Sous ROSTER_SABOTAGE=notes-write-noop, l'ecriture ne
// persiste rien -> la note a disparu apres reboot, ce test ROUGIT. Sous
// notes-read-vide, la lecture rend [] sur un disque plein -> la note ajoutee
// n'est pas listee, ce test ROUGIT. Cf sidecar/test-falsification.mjs (cas
// NOTES-PERSIST et NOTES-ECRAN-DISQUE) et les scripts test:notes:falsify*.
//
// A SEC : aucune session SDK. Usage : node test-notes.mjs
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-notes-"));
let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

/** Demarre un superviseur sur LE MEME workspace et rend un client RPC. */
async function boot() {
  const proc = spawn("node", [SUP], {
    stdio: ["pipe", "pipe", "inherit"],
    env: { ...process.env, ROSTER_WORKSPACE: WS },
  });
  const send = makeWriter(proc.stdin);
  let id = 1;
  const pend = new Map();
  const rpc = (method, params) =>
    new Promise((res, rej) => {
      const i = id++;
      pend.set(i, { res, rej });
      send({ id: i, method, params });
    });
  await new Promise((pret) =>
    readJsonLines(proc.stdout, (m) => {
      if (typeof m.id === "number") {
        const p = pend.get(m.id);
        pend.delete(m.id);
        if (p) (m.ok ? p.res(m.result) : p.rej(new Error(m.error.message)));
      } else if (m.event === "supervisor.ready") pret();
    })
  );
  const stop = async () => {
    proc.stdin.end();
    proc.kill();
    await new Promise((r) => setTimeout(r, 400));
  };
  return { rpc, stop };
}

// --- N1 : installation neuve = aucune note ---
{
  const s = await boot();
  const l = await s.rpc("notes.list");
  check(Array.isArray(l) && l.length === 0, "N1: installation neuve, 0 note");
  await s.stop();
}

// --- N2 : ajout, bascule, suppression, refus du vide (une meme session) ---
{
  const s = await boot();
  const a = await s.rpc("notes.add", { texte: "Repondre au mail EDF" });
  check(
    a && a.texte === "Repondre au mail EDF" && a.fait === false && !!a.id,
    "N2: l'ajout rend la note (texte, fait=false, id)",
  );
  let l = await s.rpc("notes.list");
  check(
    l.length === 1 && l[0].texte === "Repondre au mail EDF",
    "N2: la note ajoutee est LISTEE (l'ecran reflete le disque)",
  );

  const b = await s.rpc("notes.toggle", { id: a.id });
  check(b && b.fait === true, "N2: bascule -> fait=true");
  l = await s.rpc("notes.list");
  check(l.length === 1 && l[0].fait === true, "N2: l'etat coche est reflete dans la liste");

  const c = await s.rpc("notes.add", { texte: "MaJ du CV" });
  l = await s.rpc("notes.list");
  check(l.length === 2, "N2: compteur reel apres 2e ajout (2)");

  const r = await s.rpc("notes.remove", { id: a.id });
  check(r && r.id === a.id, "N2: la suppression rend l'id retire");
  l = await s.rpc("notes.list");
  check(l.length === 1 && l[0].id === c.id, "N2: apres suppression, seule la 2e reste");

  const vide = await s.rpc("notes.add", { texte: "   " });
  check(vide === null, "N2: un intitule vide est refuse (null)");
  l = await s.rpc("notes.list");
  check(l.length === 1, "N2: le refus n'a rien ajoute");
  await s.stop();
}

// --- N3 : PERSISTANCE - une note survit au redemarrage (le coeur du lot) ---
{
  const s1 = await boot();
  for (const n of await s1.rpc("notes.list")) await s1.rpc("notes.remove", { id: n.id });
  const a = await s1.rpc("notes.add", { texte: "Acheter du pain" });
  await s1.rpc("notes.toggle", { id: a.id });
  await s1.stop();

  const s2 = await boot();
  const l = await s2.rpc("notes.list");
  check(
    l.length === 1 && l[0].texte === "Acheter du pain",
    "N3: la note REPART apres redemarrage (persiste sur disque)",
  );
  check(l.length === 1 && l[0].fait === true, "N3: son etat coche a AUSSI persiste");
  await s2.stop();
}

fs.rmSync(WS, { recursive: true, force: true });
console.log(
  echecs === 0
    ? "\nNOTES LOCALES : N1-N3 = PASS (a sec)"
    : `\nNOTES LOCALES : ${echecs} echec(s)`,
);
process.exit(echecs === 0 ? 0 : 1);
