// VECTEUR test-pont-windows (Lot 2, G3). Le pont Windows est relance s'il meurt
// ET l'agent le SAIT (echec explicite, jamais un hang ni un faux "fait").
//
// Falsifiable A SEC via un FAUX process (spawnFn injectable) : aucun Windows requis.
//   - normal : mort -> relance -> repond ; pont arrete -> appel echoue explicitement.
//   - poste-pont-sans-relance : la relance est coupee -> apres la mort, l'appel ne
//     repond plus -> A1 (recupere apres une mort) ROUGIT.
//   - poste-pont-succes-fantome : un appel sur un pont mort rend ok:true -> A2
//     (l'agent sait) ROUGIT.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { creerPontWindows } from "./src/poste/pont-windows.mjs";

const delai = (ms) => new Promise((r) => setTimeout(r, ms));

// FAUX pont : repond "ok" a tout verbe, sauf "lent" (ne repond pas -> in-flight)
// et "bye" (se termine). Emet une ligne ready au demarrage.
function fauxPont() {
  const child = new EventEmitter();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  child.stdout = stdout;
  child.stderr = stderr;
  child.exitCode = null;
  const kill = (code = 0) => {
    if (child.exitCode !== null) return;
    child.exitCode = code;
    setImmediate(() => child.emit("exit", code));
  };
  child.kill = kill;
  child.stdin = {
    write: (s) => {
      for (const l of String(s).split("\n")) {
        const t = l.trim();
        if (!t) continue;
        let m;
        try { m = JSON.parse(t); } catch { continue; }
        if (m.verbe === "lent") continue; // jamais de reponse -> teste l'in-flight
        if (m.verbe === "bye") { setImmediate(() => kill(0)); continue; }
        setImmediate(() => stdout.write(JSON.stringify({ id: m.id, ok: true, pong: Date.now() }) + "\n"));
      }
    },
  };
  setImmediate(() => stdout.write(JSON.stringify({ ready: true, pid: 4242 }) + "\n"));
  return child;
}

let spawns = 0;
const spawnFn = () => { spawns++; return fauxPont(); };
const pont = creerPontWindows({ spawnFn, timeoutMs: 1000 });

// --- pont vivant : repond ---
{
  const r = await pont.appel("ping");
  assert.equal(r.ok, true, "pont vivant : ping repond");
  assert.equal(pont.estVivant(), true, "estVivant");
  console.log("OK pont vivant");
}

// --- A3 : une requete EN VOL a la mort echoue explicitement (pas de hang) ---
{
  const enVol = pont.appel("lent"); // le faux pont ne repond jamais a "lent"
  await delai(20);
  pont.tuerPourTest(); // je tue un process que J'AI lance (jamais un tiers)
  const r = await enVol;
  assert.equal(r.ok, false, "in-flight a la mort : echec explicite");
  assert.ok(r.raison && /mort/.test(r.raison), "raison de mort");
  console.log("OK in-flight -> echec explicite");
}

// --- A1 (G3a) : apres la mort, le pont est RELANCE et repond. FALSIFIE par
//     poste-pont-sans-relance. ---
{
  const avant = pont.relances();
  await delai(30); // laisse la relance de l'exit precedent se faire
  const r = await pont.appel("ping");
  assert.equal(r.ok, true,
    "G3a : apres la mort du pont, il est relance et repond (falsifie par poste-pont-sans-relance)");
  assert.ok(pont.relances() >= avant, "le compteur de relances a avance ou tenu");
  console.log("OK G3a relance");
}

// --- A2 (G3b) : un appel sur un pont MORT non relancable echoue EXPLICITEMENT,
//     jamais un succes fantome. FALSIFIE par poste-pont-succes-fantome. ---
{
  pont.arreter(); // mort demandee, pas de relance
  await delai(20);
  const r = await pont.appel("ping");
  assert.equal(r.ok, false,
    "G3b : un appel sur un pont mort echoue explicitement (falsifie par poste-pont-succes-fantome)");
  assert.ok(r.raison, "G3b : l'echec porte une raison");
  console.log("OK G3b echec explicite (pas de fantome)");
}

console.log("\ntest-pont-windows : TOUT VERT");
process.exit(0);
