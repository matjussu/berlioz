// PONT WINDOWS - manager cote SUPERVISEUR (Lot 2, paliers 4-5).
//
// Detient le pont python LONGUE VIE (poste/windows/pont.py), lance via python.exe
// en interop WSL->Windows. Un SEUL pont partage par tous les agents heberges.
//
// G3 (regle 9) : le pont est relance s'il meurt ET l'agent le SAIT. Concretement :
//   - a la mort du process, toute requete en vol echoue EXPLICITEMENT (raison),
//     jamais un hang ni un faux "fait" ;
//   - le pont est relance automatiquement (sauf arret demande) ;
//   - une requete adressee a un pont mort declenche la relance, ou echoue avec
//     raison si la relance est coupee - jamais un succes fantome.
//   Leviers : `poste-pont-sans-relance` (la relance est coupee -> le pont reste
//   mort, la propriete "recupere apres une mort" tombe) et `poste-pont-succes-
//   fantome` (une requete sur un pont mort rend ok:true -> la propriete "l'agent
//   sait" tombe).
//
// TESTABLE A SEC : `spawnFn` injectable (un faux process) permet de falsifier G3
// sans un vrai Windows. En production, spawnFn est absent et on lance python.exe.

import { spawn as nodeSpawn, execSync } from "node:child_process";
import { createInterface } from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sabotaged } from "../sabotage.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const SCRIPT_PONT = path.join(__dirname, "windows", "pont.py");

function cheminWindows(p) {
  try {
    return execSync(`wslpath -w ${JSON.stringify(p)}`).toString().trim();
  } catch {
    return p;
  }
}

const delai = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {object} [opt]
 * @param {Function} [opt.spawnFn]   remplace child_process.spawn (tests)
 * @param {string}   [opt.scriptPath]
 * @param {number}   [opt.timeoutMs]
 * @param {Function} [opt.onLog]     (texte) => void, pour stderr / traces
 */
export function creerPontWindows({ spawnFn, scriptPath = SCRIPT_PONT, timeoutMs = 20000, onLog } = {}) {
  let child = null;
  let ready = false;
  let readyP = null;
  let readyR = null;
  let nextId = 1;
  const waiters = new Map();
  let relances = 0;
  let arrete = false;

  function demarrer() {
    ready = false;
    readyP = new Promise((r) => (readyR = r));
    const arg = spawnFn ? scriptPath : cheminWindows(scriptPath);
    child = (spawnFn ?? nodeSpawn)("python.exe", [arg], { stdio: ["pipe", "pipe", "pipe"] });
    const rl = createInterface({ input: child.stdout });
    rl.on("line", (raw) => {
      const s = String(raw).replace(/\r$/, "").trim();
      if (!s) return;
      let o;
      try { o = JSON.parse(s); } catch { return; }
      if (o.ready) { ready = true; readyR?.(o); return; }
      const w = waiters.get(o.id);
      if (w) { waiters.delete(o.id); w(o); }
    });
    child.stderr?.on?.("data", (d) => onLog?.(String(d)));
    child.on("error", (e) => onLog?.(`pont Windows erreur spawn : ${String(e?.message ?? e)}\n`));
    child.on("exit", (code) => {
      ready = false;
      // L'AGENT SAIT : toute requete en vol echoue explicitement, jamais un hang.
      for (const [, w] of waiters) w({ ok: false, raison: `pont Windows mort (code ${code})` });
      waiters.clear();
      // RELANCE, sauf arret demande ou levier de falsification.
      if (!arrete && !sabotaged("poste-pont-sans-relance")) {
        relances++;
        onLog?.(`pont Windows relance (#${relances})\n`);
        demarrer();
      }
    });
  }

  // Demarrage PARESSEUX : le pont n'est spawne qu'au premier appel (ou a un
  // demarrage explicite). Instancier le manager cote superviseur ne lance donc
  // aucun python.exe tant qu'aucun geste windows n'est demande. La relance sur
  // mort (exit handler) reste, une fois demarre.

  async function attendrePret() {
    if (ready) return true;
    await Promise.race([readyP, delai(timeoutMs)]);
    return ready;
  }

  /**
   * Envoie un verbe au pont et rend sa reponse {ok, ...} ou {ok:false, raison}.
   * Ne pend JAMAIS : timeout -> {ok:false, raison}.
   */
  async function appel(verbe, params = {}) {
    if (!child || child.exitCode !== null) {
      // G3b (falsification) : un appel sur un pont MORT rendrait un succes fantome
      // (l'agent croirait son geste fait). Ne touche PAS le chemin vivant.
      if (sabotaged("poste-pont-succes-fantome")) return { ok: true, fantome: true };
      if (arrete || sabotaged("poste-pont-sans-relance")) {
        return { ok: false, raison: "pont Windows indisponible (relance coupee)" };
      }
      demarrer();
    }
    if (!(await attendrePret())) {
      return { ok: false, raison: "pont Windows non pret (timeout demarrage)" };
    }
    const id = nextId++;
    const p = new Promise((res) => waiters.set(id, res));
    try {
      child.stdin.write(JSON.stringify({ id, verbe, params }) + "\n");
    } catch (e) {
      waiters.delete(id);
      return { ok: false, raison: `pont Windows : ecriture impossible (${String(e?.message ?? e)})` };
    }
    const r = await Promise.race([
      p,
      delai(timeoutMs).then(() => ({ ok: false, raison: "pont Windows ne repond pas (timeout)" })),
    ]);
    waiters.delete(id);
    return r;
  }

  return {
    appel,
    estVivant: () => !!child && child.exitCode === null && ready,
    relances: () => relances,
    // Tue le pont VIVANT pour un test G3 : c'est un process qu'on a lance
    // nous-memes (jamais un process tiers). Declenche la relance normale.
    tuerPourTest: () => { try { child?.kill?.(); } catch { /* deja mort */ } },
    arreter: () => {
      arrete = true;
      try { child?.stdin?.write?.(JSON.stringify({ verbe: "bye" }) + "\n"); } catch { /* */ }
      try { child?.kill?.(); } catch { /* */ }
    },
  };
}
