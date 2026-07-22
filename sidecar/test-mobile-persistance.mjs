// L'INTERRUPTEUR SE SOUVIENT - dans LES DEUX SENS.
//
// Modele valide par Matteo (21/07) : eteint a l'installation, allume une fois
// par choix conscient, puis persiste (la vue mobile repart avec Roster).
//
// La symetrie compte autant que la reprise : un interrupteur ETEINT doit le
// rester apres un redemarrage. Sinon on aurait un etat qui ne survit pas a
// l'evenement qui l'a produit - la version inverse du motif de la semaine, et
// la pire ici : une ecoute reseau qui revient toute seule apres avoir ete
// coupee.
//
// A SEC : aucune session SDK. Usage : node test-mobile-persistance.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-mobpers-"));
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

// --- MP1 : installation neuve = interrupteur ETEINT, rien n'ecoute ---
{
  const s = await boot();
  const st = await s.rpc("mobile.status");
  check(st.ecoute === false, "MP1: installation neuve, rien n'ecoute");
  check(
    st.active_par_l_utilisateur === false,
    "MP1: l'interrupteur est ETEINT tant que personne ne l'a allume"
  );
  await s.stop();
}

// --- MP2 : allume une fois -> repart au demarrage suivant ---
{
  const s1 = await boot();
  const d = await s1.rpc("mobile.start", { port: 0 });
  check(d.ecoute === true && d.host === "127.0.0.1", "MP2: activation, loopback par defaut");
  await s1.stop();

  const s2 = await boot();
  const st = await s2.rpc("mobile.status");
  check(st.ecoute === true, "MP2: la vue mobile REPART avec Roster (choix persiste)");
  check(st.active_par_l_utilisateur === true, "MP2: l'interrupteur est reste allume");
  check(st.host === "127.0.0.1", "MP2: la reprise garde la boucle locale");
  await s2.stop();
}

// --- MP3 : eteint -> RESTE eteint apres redemarrage ---
{
  const s1 = await boot();
  const a = await s1.rpc("mobile.stop");
  check(a.ecoute === false, "MP3: extinction immediate");
  await s1.stop();

  const s2 = await boot();
  const st = await s2.rpc("mobile.status");
  check(
    st.ecoute === false,
    "MP3: apres extinction, RIEN ne rouvre au demarrage suivant"
  );
  check(
    st.active_par_l_utilisateur === false,
    "MP3: l'interrupteur eteint survit au redemarrage"
  );
  await s2.stop();
}

fs.rmSync(WS, { recursive: true, force: true });
console.log(
  echecs === 0
    ? "\nPERSISTANCE VUE MOBILE : MP1-MP3 = PASS (a sec)"
    : `\nPERSISTANCE VUE MOBILE : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
