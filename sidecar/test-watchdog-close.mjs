// GARANTIE regle 9 - WATCHDOG de fin de vie du moteur (fix orphelin app-close, 31/08).
//
// Propriete protegee : quand le client DESKTOP se deconnecte (l'app se ferme -> la
// WS tombe) et que PERSONNE ne revient dans la grace, le moteur (dev-bridge +
// superviseur) S'AUTO-TERMINE. Origine : mesure du 31/08, tuer/quitter l'app ne
// propage aucun signal/EOF au node WSL (parente Relay interop) -> orphelin ; le
// seul signal fiable = la deconnexion WS.
//
// FALSIFICATION (regle 9) : levier ROSTER_SABOTAGE=watchdog-off -> le watchdog est
// desarme -> le moteur SURVIT au depart du client -> l'assertion "exit dans la
// grace" ROUGIT. Gardes : reload (reconnexion dans la grace -> survit) + cold-start
// (jamais de client -> ne se suicide pas). Vrai spawn (dev-bridge + superviseur),
// port de test + workspace temp + grace courte ; daemons qmd/vault desarmes pour un
// superviseur lean.
//
// Usage : node --test sidecar/test-watchdog-close.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import net from "node:net";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEVBRIDGE = path.join(__dirname, "src/dev-bridge.mjs");
const GRACE = 700; // ms - court pour le test (defaut prod = 10s)
const MARGE = 1200; // au-dela de la grace, laisse le teardown superviseur + exit se faire
const BASE_SABOTAGE = "qmd-http-partage-absent,vault-partage-absent"; // superviseur lean

let portSeq = 8821;
const nextPort = () => portSeq++;
const delai = (ms) => new Promise((r) => setTimeout(r, ms));

// Resout quand 127.0.0.1:port accepte un TCP connect (le pont ecoute).
function attendrePont(port, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const essai = () => {
      const s = net.connect({ host: "127.0.0.1", port });
      s.on("connect", () => { s.destroy(); resolve(); });
      s.on("error", () => {
        s.destroy();
        if (Date.now() - t0 > timeoutMs) reject(new Error(`pont ${port} pas up dans le delai`));
        else setTimeout(essai, 60);
      });
    };
    essai();
  });
}

function lancerPont({ port, sabotage }) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "wd-"));
  const proc = spawn("node", [DEVBRIDGE], {
    stdio: ["ignore", "ignore", "ignore"],
    env: {
      ...process.env,
      ROSTER_BRIDGE_PORT: String(port),
      ROSTER_BRIDGE_HOST: "127.0.0.1",
      ROSTER_WORKSPACE: ws,
      ROSTER_WATCHDOG_GRACE_MS: String(GRACE),
      ROSTER_SABOTAGE: sabotage ? `${BASE_SABOTAGE},${sabotage}` : BASE_SABOTAGE,
    },
  });
  const etat = { proc, exited: false, code: null };
  proc.on("exit", (code) => { etat.exited = true; etat.code = code; });
  return etat;
}

function connecter(port) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    ws.on("open", () => resolve(ws));
    ws.on("error", reject);
    setTimeout(() => reject(new Error("connexion ws timeout")), 3000);
  });
}

const tuer = (etat) => { if (!etat.exited) { try { etat.proc.kill("SIGKILL"); } catch {} } };

test("POSITIVE : le client desktop part -> le moteur s'auto-termine dans la grace", async () => {
  const port = nextPort();
  const e = lancerPont({ port });
  try {
    await attendrePont(port);
    const ws = await connecter(port);
    await delai(120);
    ws.close();
    await delai(GRACE + MARGE);
    assert.equal(e.exited, true, "le moteur doit avoir EXIT apres la grace, suite au depart du client desktop");
  } finally { tuer(e); }
});

test("FALSIFICATION (levier watchdog-off) : le moteur SURVIT au depart du client", async () => {
  const port = nextPort();
  const e = lancerPont({ port, sabotage: "watchdog-off" });
  try {
    await attendrePont(port);
    const ws = await connecter(port);
    await delai(120);
    ws.close();
    await delai(GRACE + MARGE);
    assert.equal(e.exited, false, "sous watchdog-off, le moteur NE DOIT PAS s'auto-terminer (prouve que le watchdog porte la garantie)");
  } finally { tuer(e); }
});

test("GARDE reload : une reconnexion dans la grace annule l'auto-terminaison", async () => {
  const port = nextPort();
  const e = lancerPont({ port });
  try {
    await attendrePont(port);
    const ws1 = await connecter(port);
    await delai(120);
    ws1.close();            // le client part
    await delai(Math.floor(GRACE / 3)); // ... mais revient AVANT la fin de la grace
    const ws2 = await connecter(port);
    await delai(GRACE + MARGE);
    assert.equal(e.exited, false, "une reconnexion dans la grace (reload webview) doit annuler l'auto-terminaison");
    ws2.close();
  } finally { tuer(e); }
});

test("GARDE cold-start : jamais de client -> le moteur ne se suicide PAS", async () => {
  const port = nextPort();
  const e = lancerPont({ port });
  try {
    await attendrePont(port);
    await delai(GRACE + MARGE); // aucun client ne connecte
    assert.equal(e.exited, false, "un moteur qui n'a jamais eu de client ne doit pas s'auto-terminer (garde cold-start)");
  } finally { tuer(e); }
});
