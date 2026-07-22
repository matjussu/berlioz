// Vecteur : le pont de dev rejoue `supervisor.ready` a CHAQUE client, pas
// seulement au premier.
//
// Defaut reel (22/07, vecteur regles-ui) : le backlog du pont - dont
// supervisor.ready - etait vide vers le PREMIER client connecte, puis jete.
// Une connexion ephemere (poser un decor via approval.seed) consommait donc
// l'evenement, et la page connectee ENSUITE restait en "Connexion au
// superviseur" pour toujours : loadLists n'est declenche que par cet
// evenement (useRoster). Meme symptome pour un simple rechargement de page
// en mode navigateur : tout client apres le premier etait aveugle.
//
// Toute attente est BORNEE : un pont casse doit faire ROUGIR le vecteur,
// jamais le suspendre (lecon du meme jour).
//
// Usage : node test-pont-ready-rejoue.mjs
// Falsification : ROSTER_SABOTAGE=pont-sans-rejeu-ready node test-pont-ready-rejoue.mjs

import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

// Discipline : JAMAIS le workspace reel, meme pour un test de fumee.
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-pont-ready-"));
const PORT = 8796;

// Un listener perime d'un run precedent donnerait EADDRINUSE : on nettoie.
try {
  execSync(`fuser -k ${PORT}/tcp 2>/dev/null`);
} catch {
  /* port libre */
}

/** Ouverture WebSocket BORNEE : un handshake qui stalle doit rougir. */
async function ouvrir() {
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  await new Promise((r, j) => {
    const t = setTimeout(() => j(new Error("ouverture du pont sans reponse")), 5_000);
    ws.addEventListener("open", () => {
      clearTimeout(t);
      r();
    });
    ws.addEventListener("error", () => {
      clearTimeout(t);
      j(new Error("pont injoignable"));
    });
  });
  return ws;
}

/**
 * Se connecte, attend `supervisor.ready` au plus `ms` millisecondes, puis
 * referme. Rend true/false, ne se suspend jamais.
 */
async function clientVoitReady(ms) {
  const ws = await ouvrir();
  try {
    return await new Promise((resolve) => {
      const t = setTimeout(() => resolve(false), ms);
      ws.addEventListener("message", (e) => {
        for (const ligne of String(e.data).split("\n").filter(Boolean)) {
          let m;
          try {
            m = JSON.parse(ligne);
          } catch {
            continue;
          }
          if (m.event === "supervisor.ready") {
            clearTimeout(t);
            resolve(true);
          }
        }
      });
    });
  } finally {
    ws.close();
  }
}

/** Un appel RPC borne, pour verifier que le rejeu ne casse pas les requetes. */
async function rpcListe(ms) {
  const ws = await ouvrir();
  try {
    return await new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), ms);
      ws.addEventListener("message", (e) => {
        for (const ligne of String(e.data).split("\n").filter(Boolean)) {
          let m;
          try {
            m = JSON.parse(ligne);
          } catch {
            continue;
          }
          if (m.id === 1) {
            clearTimeout(t);
            resolve(m.ok ? m.result : null);
          }
        }
      });
      ws.send(JSON.stringify({ id: 1, method: "agent.list", params: undefined }));
    });
  } finally {
    ws.close();
  }
}

// Le spawn PRECEDE le try : des ici, le finally couvre TOUT - y compris un
// pont qui ne demarre jamais. L'attente de demarrage etait d'abord hors du
// try, et son timeout laissait un bridge orphelin sur le port plus le
// tmpdir (remarque de review du 22/07).
const bridge = spawn("node", [path.join(__dirname, "src", "dev-bridge.mjs")], {
  stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_BRIDGE_PORT: String(PORT) },
});

try {
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("dev-bridge timeout")), 10_000);
    bridge.stdout.on("data", (d) => {
      if (String(d).includes("ws://")) {
        clearTimeout(t);
        resolve();
      }
    });
  });

  // R1 : le PREMIER client apprend que le superviseur est pret. C'est aussi
  // le controle de l'instrument : si ce cas echoue, le predicat ne sait pas
  // lire l'evenement et R2 ne prouverait rien.
  check(await clientVoitReady(10_000), "R1: le premier client recoit supervisor.ready");

  // R2 : LE defaut. Un client qui arrive APRES qu'un autre a consomme le
  // backlog doit apprendre la meme chose. C'est la page apres une connexion
  // ephemere, ou une page rechargee.
  check(await clientVoitReady(5_000), "R2: un client SUIVANT recoit aussi supervisor.ready");

  // R3 : et un troisieme, apres un aller-retour RPC intercale - le motif
  // exact du vecteur regles-ui (seed ephemere puis page).
  const liste = await rpcListe(5_000);
  check(Array.isArray(liste), "R3: une requete RPC intercalee obtient sa reponse");
  check(await clientVoitReady(5_000), "R3: le client d'apres n'est pas aveugle pour autant");
} finally {
  bridge.kill();
  fs.rmSync(WS, { recursive: true, force: true });
}

if (failures) {
  console.error(`\n${failures} echec(s)`);
  process.exit(1);
}
console.log("\ntest-pont-ready-rejoue : tout est vert");
