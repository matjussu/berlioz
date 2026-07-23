// LANCEUR DE RECETTE 5G - demarre un VRAI supervisor, lie la vue mobile sur
// l'IP tailnet, et laisse tourner pour que Matteo tape depuis son telephone.
//
// Ce n'est PAS un test : c'est le harnais de la recette humaine. Il exerce les
// VRAIS handlers de production (la garde, l'appairage, les quatre gestes via
// le supervisor), sur un workspace dedie pour ne pas toucher l'etat reel de
// Matteo ni le run de falsification en cours.
//
// Usage : node recette-tailnet.mjs <ip-tailnet>
// Ctrl-C pour arreter (et delier le tailnet).

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { detecterTailnet } from "./src/mobile/tailnet.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const IP = process.argv[2];
const PORT = 8792;
if (!IP) {
  console.error("usage: node recette-tailnet.mjs <ip-tailnet>");
  process.exit(2);
}

// La detection GATE le bind : on ne se lie jamais a une adresse absente.
const det = detecterTailnet();
if (!det.up || det.ipv4 !== IP) {
  console.error(`ABANDON : detection ne confirme pas ${IP}.`);
  console.error(JSON.stringify(det, null, 2));
  if (det.guide) console.error(`Guide : ${det.guide}`);
  process.exit(2);
}
console.log(`Detection OK : tailnet up, IP ${det.ipv4} (mesuree, pas devinee).`);

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-recette-"));
const SUP = path.join(__dirname, "src/supervisor.mjs");

const pending = new Map();
let nextId = 1;
const proc = spawn("node", [SUP], {
  stdio: ["pipe", "pipe", "inherit"],
  env: { ...process.env, ROSTER_WORKSPACE: WS },
});
const send = makeWriter(proc.stdin);
let onEvent = () => {};
readJsonLines(proc.stdout, (msg) => {
  if (typeof msg.id === "number") {
    const p = pending.get(msg.id);
    if (p) { pending.delete(msg.id); msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error?.message)); }
    return;
  }
  onEvent(msg);
});
const rpc = (method, params) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    send({ id, method, params });
  });
const attendre = (pred, ms = 10000) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout ready")), ms);
    onEvent = (m) => { if (pred(m)) { clearTimeout(t); resolve(m); } };
  });

await attendre((m) => m.event === "supervisor.ready");

// Un agent de demo, cible du geste eteindre/rallumer.
await rpc("agent.create", { slug: "demo", name: "Agent Demo" });

// BIND SUR LE TAILNET. host explicite = l'IP tailnet, jamais 0.0.0.0 : le LAN
// ne peut pas joindre par accident.
const etat = await rpc("mobile.start", { port: PORT, host: IP });
console.log(`\nServeur mobile lie : ${JSON.stringify(etat)}`);

// URL MESUREE depuis l'adresse reelle du socket.
const st = await rpc("mobile.status");
console.log(`URL distante mesuree : ${st.url_distante}`);
console.log(`tailnet vivant : ${JSON.stringify(st.tailnet)}`);

// Code d'appairage a afficher "sur le poste" (ici, dans ce terminal).
const app = await rpc("mobile.appairage.ouvrir");
console.log(`\n================ CODE D'APPAIRAGE : ${app.code} ================`);
console.log(`(valide jusqu'a ${app.expire_le})`);

// L'octroi du droit d'AGIR n'est PAS automatique - c'est le comportement de
// PROD : s'appairer donne LIRE, jamais AGIR. Le droit d'agir s'accorde par le
// verbe `mobile.agir.accorder` (verbe reel, teste), qui n'a PAS encore de
// bouton bureau. Pour la recette, on le declenche par un fichier-signal :
// tant qu'il est absent, un appareil appaire est en LIRE SEUL - ce qui permet
// de prouver le REFUS (tap 3a) sur le vrai chemin.
const TRIGGER = path.join(os.tmpdir(), "roster-recette-grant-agir");
try { fs.unlinkSync(TRIGGER); } catch {}

console.log(`\nPRET. Sequence pour Matteo (telephone, wifi COUPE, 5G) :`);
console.log(`  Tap 1 : http://${IP}:${PORT}/            -> la page Roster se charge`);
console.log(`  Tap 2 : http://${IP}:${PORT}/api/agents  -> "appareil non appaire" (SANS s'appairer)`);
console.log(`  Tap 3a: entrer le code ${app.code} (LIRE seul), taper Eteindre -> REFUS attendu`);
console.log(`  Tap 3b: octroi du droit d'agir (touch ${TRIGGER}), re-taper Eteindre -> l'agent tombe`);
console.log(`\nPour declencher 3b : touch ${TRIGGER}`);

// Boucle de surveillance : etat toutes les 10s + re-mesure tailnet + octroi
// SUR SIGNAL uniquement.
setInterval(async () => {
  try {
    const s = await rpc("mobile.status");
    const appareils = await rpc("mobile.appairage.etat");
    const liste = appareils.appareils ?? [];
    const octroiDemande = fs.existsSync(TRIGGER);
    console.log(
      `[${new Date().toISOString()}] ecoute=${s.ecoute} url=${s.url_distante} ` +
      `tailnet_vivant=${s.tailnet?.vivant} appaires=${liste.length} octroi_demande=${octroiDemande}`
    );
    for (const a of liste) {
      const peutAgir = Boolean(a.agir_jusqu_a) && new Date(a.agir_jusqu_a) > new Date();
      console.log(`    - ${a.nom} (${a.id.slice(0, 8)}) : ${peutAgir ? "PEUT AGIR" : "LIRE seul"}`);
      // octroi UNIQUEMENT si le fichier-signal est present (tap 3b)
      if (octroiDemande && !peutAgir) {
        await rpc("mobile.agir.accorder", { id: a.id });
        console.log(`      -> droit d'AGIR accorde a ${a.nom} via le VERBE reel mobile.agir.accorder (declenche en CLI - pas de bouton bureau)`);
      }
    }
  } catch (e) {
    console.log(`[status] ${e.message}`);
  }
}, 10000);

process.on("SIGINT", async () => {
  console.log("\nArret : on delie le tailnet et on nettoie.");
  try { await rpc("mobile.stop"); } catch {}
  proc.stdin.end();
  fs.rmSync(WS, { recursive: true, force: true });
  process.exit(0);
});
