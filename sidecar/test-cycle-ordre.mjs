// LE CYCLE COMPLET D'UN ORDRE : dispatch -> ack -> visible sur LES DEUX surfaces.
//
// POURQUOI CE VECTEUR EXISTE, et c'est la seule chose importante a lire ici.
//
// Le 01/08, le vecteur de la porte de dispatch portait 17 assertions et tenait
// trois leviers de falsification. Il n'a pas vu que **personne ne pouvait
// repondre a un ordre venu du poste** : `order.dispatch` posait un ordre dont
// l'emetteur n'etait pas un participant du bus, donc `bus.publish` refusait
// tout `order-ack` adresse a lui - "destinataire inconnu: poste".
//
// Aucun de ces 17 tests ne pouvait l'attraper : ils verifiaient tous le DEPART.
// Que l'ordre parte, qu'il porte le bon emetteur, qu'il refuse un identifiant
// choisi, que l'ancienne porte soit fermee. **Un aller sans retour se teste
// tres bien et ne sert a rien.**
//
// C'est le premier RETOUR reel qui l'a trouve, en production, sur le premier
// ordre que Matteo regardait. Ce vecteur est ce qui aurait du exister avant.
//
// LA LECON, ecrite ici pour le prochain lot : un vecteur qui suit une donnee
// doit la suivre jusqu'a l'ecran ou elle sert, et revenir. Le point d'arret
// naturel - "l'ordre est pose" - est un point d'arret de CONSTRUCTION, pas
// d'usage.
//
// Usage : node test-cycle-ordre.mjs

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "cycle-ordre-"));
const PORT = 8896;

let echecs = 0;
const check = (cond, libelle) => {
  console.log(`${cond ? "OK  " : "FAIL"} ${libelle}`);
  if (!cond) echecs++;
};

const proc = spawn("node", [SUP], {
  stdio: ["pipe", "pipe", "inherit"],
  env: { ...process.env, ROSTER_WORKSPACE: WS },
});
const send = makeWriter(proc.stdin);
let n = 1;
const pend = new Map();
readJsonLines(proc.stdout, (m) => {
  if (typeof m.id !== "number") return;
  const q = pend.get(m.id);
  pend.delete(m.id);
  m.ok ? q.resolve(m.result) : q.reject(new Error(m.error.message));
});
const rpc = (method, params) =>
  new Promise((resolve, reject) => {
    const id = n++;
    pend.set(id, { resolve, reject });
    send({ id, method, params });
  });
const rpcRefuse = async (method, params) => {
  try {
    await rpc(method, params);
    return null;
  } catch (e) {
    return e;
  }
};

await new Promise((r) => setTimeout(r, 1500));
await rpc("agent.create", { slug: "dev", name: "Dev" });
await rpc("mobile.start", { port: PORT, host: "127.0.0.1" });

// ---------------------------------------------------------------------------
// L'ALLER - deja couvert ailleurs, repris ici parce que la suite en depend.
// ---------------------------------------------------------------------------
const d = await rpc("order.dispatch", { to: "dev", title: "Cycle complet" });
check(d.from === "poste", "ALLER : l'ordre est emis par le poste");

// ---------------------------------------------------------------------------
// LE RETOUR - ce que 17 assertions n'avaient pas vu.
//
// L'agent repond a l'emetteur de l'ordre. Si le poste n'est pas un participant
// du bus, cette publication echoue et l'ordre reste `dispatched` pour toujours.
// ---------------------------------------------------------------------------
const ack = await rpcRefuse("bus.publish", {
  envelope: {
    from: "dev",
    to: d.from, // on repond A L'EMETTEUR, comme le ferait un vrai agent
    type: "order-ack",
    payload: { order_id: d.order_id },
  },
});
check(ack === null, `RETOUR : un agent peut repondre a l'emetteur de l'ordre${ack ? ` (refuse : ${ack.message})` : ""}`);

// ---------------------------------------------------------------------------
// L'EFFET, sur LES DEUX surfaces. Le retour ne vaut que s'il se voit.
//
// Les deux sont exigees separement : la projection mobile enumere ses champs a
// la main, elle a deja perdu `clos` une fois de cette facon. Verifier une seule
// surface laisserait l'autre libre de diverger.
// ---------------------------------------------------------------------------
const bureau = (await rpc("order.list")).find((o) => o.order_id === d.order_id);
check(bureau?.status === "acked", `EFFET bureau : l'ordre passe a "acked" (lu: ${bureau?.status})`);

const ouv = await rpc("mobile.appairage.ouvrir");
const rep = await fetch(`http://127.0.0.1:${PORT}/api/appairage`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ code: ouv.code, nom: "vecteur" }),
});
const jeton = (await rep.json()).jeton;
const mobile = await (
  await fetch(`http://127.0.0.1:${PORT}/api/planning`, { headers: { "x-roster-appareil": jeton } })
).json();
const vuTelephone = mobile.find((o) => o.order_id === d.order_id);
check(
  vuTelephone?.status === "acked",
  `EFFET telephone : la meme evolution est visible sur la projection mobile (lu: ${vuTelephone?.status})`
);

// ---------------------------------------------------------------------------
// LE TEMOIN - le correctif ouvre LE POSTE, pas tout le monde.
//
// Sans lui, "l'ack passe" ne distinguerait pas "le poste est enregistre" de
// "le bus accepte n'importe quel destinataire". La garde des destinataires
// inconnus est une propriete du bus (bus.mjs:159) et elle doit survivre a ce
// correctif.
// ---------------------------------------------------------------------------
const versInconnu = await rpcRefuse("bus.publish", {
  envelope: {
    from: "dev",
    to: "participant-qui-n-existe-pas",
    type: "order-ack",
    payload: { order_id: d.order_id },
  },
});
check(
  versInconnu !== null && /destinataire inconnu/.test(versInconnu.message),
  "TEMOIN : un retour vers un participant inconnu reste refuse"
);

// ---------------------------------------------------------------------------
// TEMOIN NEGATIF sur l'effet : un ordre jamais acquitte ne se dit pas acquitte.
// Sans lui, un `order.list` qui rendrait "acked" pour tout passerait EFFET.
// ---------------------------------------------------------------------------
const muet = await rpc("order.dispatch", { to: "dev", title: "Jamais acquitte" });
const restant = (await rpc("order.list")).find((o) => o.order_id === muet.order_id);
check(
  restant?.status === "dispatched",
  `TEMOIN NEGATIF : un ordre sans retour reste "dispatched" (lu: ${restant?.status})`
);

proc.stdin.end();
await new Promise((r) => proc.on("exit", r));
fs.rmSync(WS, { recursive: true, force: true });
console.log(echecs === 0 ? "\nCYCLE ORDRE : tout est vert" : `\nCYCLE ORDRE : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
