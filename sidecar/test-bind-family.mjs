// GARANTIE règle 9 - ACCORD DE FAMILLE D'ADRESSE du pont loopback (Lot 3.2).
//
// Propriete protegee : l'app (client de la famille de PONT_LOOPBACK_HOST) joint
// TOUJOURS le moteur (serveur binde sur PONT_LOOPBACK_HOST). Source du finding :
// preuve live du 30/08, l'app tapait `::1` (localhost->IPv6 sous Windows) et un
// bind IPv4-seul l'aurait laissee sans reponse.
//
// FALSIFICATION (regle 9) : on casse la propriete par un LEVIER EXPLICITE - binder
// la MAUVAISE famille pour l'app - et on EXIGE que la connexion de l'app RATE. Le
// levier de prod est reel : ROSTER_BRIDGE_HOST (dev-bridge.mjs) ; ici on l'exerce
// au niveau du bind WebSocketServer (meme lib que le pont) + connexion TCP reelle
// (ce que Test-NetConnection / le forwarding mesurent). Le test confronte le
// comportement REEL, il ne se fie pas au predicat clientAtteintBind (dernier bloc
// = cale du predicat sur ce reel).
//
// Usage : node --test sidecar/test-bind-family.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { WebSocketServer } from "ws";
import { PONT_LOOPBACK_HOST, clientAtteintBind } from "../src/lib/transport-ws.mjs";

const familleApp = PONT_LOOPBACK_HOST.includes(":") ? 6 : 4;
// La MAUVAISE famille pour l'app (le levier de la falsification).
const familleOpposee = familleApp === 4 ? "::1" : "127.0.0.1";

function bind(host) {
  return new Promise((resolve, reject) => {
    const wss = new WebSocketServer({ host, port: 0 }); // port ephemere -> zero conflit
    wss.on("listening", () => resolve({ wss, port: wss.address().port }));
    wss.on("error", reject);
  });
}

function tcp(host, port) {
  return new Promise((resolve) => {
    const s = net.connect({ host, port, family: host.includes(":") ? 6 : 4 });
    let done = false;
    const fin = (ok, code) => { if (done) return; done = true; s.destroy(); resolve({ ok, code }); };
    s.on("connect", () => fin(true, null));
    s.on("error", (e) => fin(false, e.code || String(e)));
    setTimeout(() => fin(false, "timeout"), 1500);
  });
}

const close = (wss) => new Promise((r) => wss.close(r));

test("POSITIVE : l'app joint le bind sur PONT_LOOPBACK_HOST (accord de famille)", async () => {
  const { wss, port } = await bind(PONT_LOOPBACK_HOST);
  try {
    const r = await tcp(PONT_LOOPBACK_HOST, port);
    assert.ok(r.ok, `l'app (famille IPv${familleApp}) doit joindre le bind ${PONT_LOOPBACK_HOST} (code=${r.code})`);
  } finally {
    await close(wss);
  }
});

test("FALSIFICATION (levier famille) : bind MAUVAISE famille -> l'app RATE", async () => {
  // Bind sur la famille OPPOSEE a l'app : c'est le sabotage de l'accord.
  const { wss, port } = await bind(familleOpposee);
  try {
    // TEMOIN : le serveur est VIVANT (un client de SA famille le joint). Sans ce
    // temoin, un echec cote app pourrait venir d'un serveur mort, pas de la
    // famille -> la falsification ne prouverait rien (regle 9, controle positif).
    const temoin = await tcp(familleOpposee, port);
    assert.ok(temoin.ok, `TEMOIN : le serveur ${familleOpposee} doit etre joignable par sa propre famille (sinon c'est le setup qui casse, pas la garantie) (code=${temoin.code})`);

    // LA FALSIFICATION : le client de la famille de l'app NE joint PAS un bind de
    // la mauvaise famille. Si ce vert devenait "ok", l'accord de famille ne
    // protegerait rien (on pourrait binder n'importe quoi).
    const r = await tcp(PONT_LOOPBACK_HOST, port);
    assert.equal(r.ok, false, "un bind de la MAUVAISE famille ne DOIT PAS etre joint par l'app");
    assert.equal(r.code, "ECONNREFUSED", `refus par famille attendu = ECONNREFUSED (recu ${r.code})`);
  } finally {
    await close(wss);
  }
});

test("le predicat clientAtteintBind est cale sur le reel mesure (30/08)", () => {
  // Meme famille -> joint ; famille opposee -> non ; dual-stack (*/::) -> joint.
  assert.equal(clientAtteintBind(PONT_LOOPBACK_HOST, PONT_LOOPBACK_HOST), true);
  assert.equal(clientAtteintBind(PONT_LOOPBACK_HOST, familleOpposee), false);
  assert.equal(clientAtteintBind(PONT_LOOPBACK_HOST, undefined), true);
  assert.equal(clientAtteintBind(PONT_LOOPBACK_HOST, "::"), true);
  assert.equal(clientAtteintBind(PONT_LOOPBACK_HOST, "0.0.0.0"), true);
});
