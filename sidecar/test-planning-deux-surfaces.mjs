// LES DEUX SURFACES DU MEME PLANNING DOIVENT S'ACCORDER.
//
// LE DEFAUT QU'IL FERME (mesure du 01/08). La projection mobile
// (mobile/server.mjs) enumere ses champs un par un - c'est voulu, elle
// minimise : un telephone n'a pas besoin du resume de livraison ni des chemins
// d'artefacts. Mais `clos` manquait a la liste. Consequence : un ordre que
// l'humain a MARQUE FINI apparaissait « livré » sur le telephone, alors que le
// bureau le range en colonne CLOS.
//
// POURQUOI C'EST GRAVE ET PAS COSMETIQUE. Livre et clos ne sont pas deux mots
// pour la meme chose : le bus dit qu'un agent a livre, il ne peut pas dire que
// l'humain a regarde et considere l'affaire close. Le second est un GESTE, et
// il n'existait nulle part avant d'etre livre. Le faire disparaitre de la
// surface mobile efface le seul geste humain du planning - et pendant les 18
// jours ou le telephone est la seule surface, c'est le seul endroit ou Matteo
// le verrait.
//
// CE QUE CE VECTEUR JUGE, et ce qu'il ne juge pas : que les deux surfaces
// s'accordent sur l'ETAT d'un ordre clos. Il ne juge pas que la projection
// porte les MEMES champs - elle minimise a dessein, et l'exiger figerait cette
// decision produit dans un test.
//
// Ecrit AVANT le correctif et exerce sur le code qui portait le defaut.
//
// Usage : node test-planning-deux-surfaces.mjs

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "deux-surfaces-"));
const PORT = 8897;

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

await new Promise((r) => setTimeout(r, 1500));
await rpc("agent.create", { slug: "jarvis", name: "Jarvis" });
await rpc("agent.create", { slug: "dev", name: "Dev" });
await rpc("mobile.start", { port: PORT, host: "127.0.0.1" });

// ---- un ordre livre PUIS clos par l'humain
const d = await rpc("order.dispatch", { to: "dev", title: "Ordre livre puis clos" });
await rpc("bus.publish", {
  envelope: {
    from: "dev",
    to: "jarvis",
    type: "order-done",
    payload: { order_id: d.order_id, summary: "fait" },
  },
});
await rpc("order.clore", { order_id: d.order_id, note: "vu et integre" });

// TEMOIN : un second ordre livre mais NON clos. Sans lui, une projection qui
// declarerait TOUT clos passerait l'assertion principale - « les deux surfaces
// s'accordent » et « la projection dit clos a tout le monde » se ressemblent.
const t = await rpc("order.dispatch", { to: "dev", title: "Ordre livre non clos" });
await rpc("bus.publish", {
  envelope: {
    from: "dev",
    to: "jarvis",
    type: "order-done",
    payload: { order_id: t.order_id, summary: "fait aussi" },
  },
});

// ---- surface BUREAU
const bureau = await rpc("order.list");
const bClos = bureau.find((o) => o.order_id === d.order_id);
const bNonClos = bureau.find((o) => o.order_id === t.order_id);
check(!!bClos?.clos, "BUREAU : l'ordre clos porte sa cloture");
check(!bNonClos?.clos, "BUREAU : l'ordre non clos ne la porte pas");

// ---- surface MOBILE, par le chemin reel
const ouv = await rpc("mobile.appairage.ouvrir");
const rep = await fetch(`http://127.0.0.1:${PORT}/api/appairage`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ code: ouv.code, nom: "vecteur" }),
});
const jeton = (await rep.json()).jeton;
const r = await fetch(`http://127.0.0.1:${PORT}/api/planning`, {
  headers: { "x-roster-appareil": jeton },
});
const mobile = await r.json();
const mClos = mobile.find((o) => o.order_id === d.order_id);
const mNonClos = mobile.find((o) => o.order_id === t.order_id);

check(!!mClos, "MOBILE : l'ordre clos est present dans la projection");
check(
  Boolean(mClos?.clos),
  "ACCORD : un ordre clos au bureau est clos sur le telephone (il ne se lit pas « livré »)"
);
check(
  !mNonClos?.clos,
  "TEMOIN : un ordre livre mais NON clos ne se dit pas clos sur le telephone"
);

proc.stdin.end();
await new Promise((r2) => proc.on("exit", r2));
fs.rmSync(WS, { recursive: true, force: true });
console.log(echecs === 0 ? "\nDEUX SURFACES : PASS" : `\nDEUX SURFACES : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
