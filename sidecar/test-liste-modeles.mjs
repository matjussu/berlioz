// Vecteur LISTE DES MODELES MESUREE : le selecteur s'alimente aupres du SDK,
// jamais d'une table figee.
//
// Constat (spec du 22/07) : Fable 5 absent du choix des modeles parce que la
// table MODELES de l'ecran etait en dur - une table figee perime au prochain
// modele, en silence. La doc SDK recommande la liste a runtime
// (supportedModels), et le pattern de mesure existe deja (capabilities).
//
// Usage : node test-liste-modeles.mjs
// Falsification : ROSTER_SABOTAGE=selecteur-liste-morte -> L1 rougit.

import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-liste-modeles-"));
const PORT = 8799;

try {
  execSync(`fuser -k ${PORT}/tcp 2>/dev/null`);
} catch {
  /* port libre */
}

const bridge = spawn("node", [path.join(__dirname, "src", "dev-bridge.mjs")], {
  stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_BRIDGE_PORT: String(PORT) },
});

async function rpc(method, params) {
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
  try {
    return await new Promise((resolve, reject) => {
      // La premiere mesure ouvre une sonde SDK : ~5s a chaud, mais le
      // demarrage a froid peut depasser 30s (mesure du 22/07 : un premier
      // appel a 60s+ puis 5.7s). Borne large, jamais une suspension.
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 90_000);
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
            m.ok ? resolve(m.result) : reject(new Error(m.error?.message ?? "echec"));
          }
        }
      });
      ws.send(JSON.stringify({ id: 1, method, params }));
    });
  } finally {
    ws.close();
  }
}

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

  // L1 : la liste est MESUREE et exploitable par un selecteur.
  const r = await rpc("models.list", undefined);
  check(r?.mesure === true, "L1: la liste des modeles est MESUREE aupres du SDK");
  check(Array.isArray(r?.modeles) && r.modeles.length > 0, "L1: elle contient des modeles");
  check(
    (r?.modeles ?? []).every((m) => typeof m.id === "string" && m.id.length > 0),
    "L1: chaque modele porte un identifiant exploitable"
  );
  const ids = (r?.modeles ?? []).map((m) => m.id);
  check(new Set(ids).size === ids.length, "L1: aucun identifiant duplique");
  check(Boolean(r?.mesure_a), "L1: la mesure est datee");

  // L2 : la re-demande sert le cache (meme date), pas une re-sonde.
  const r2 = await rpc("models.list", undefined);
  check(
    r2?.mesure === true && r2?.mesure_a === r?.mesure_a,
    "L2: la relecture sert le cache de mesure (meme horodatage)"
  );
} finally {
  bridge.kill();
  fs.rmSync(WS, { recursive: true, force: true });
}

if (echecs) {
  console.error(`\n${echecs} echec(s)`);
  process.exit(1);
}
console.log("\ntest-liste-modeles : tout est vert");
