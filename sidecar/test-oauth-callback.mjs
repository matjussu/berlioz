// RETOUR OAuth via le pont 8790 (fix loopback, 08/09). Teste le VRAI chemin
// end-to-end cote WSL, sans Google ni navigateur Windows : on boote le pont
// (dev-bridge -> superviseur) sur un port de test, un stub sert le token endpoint,
// et un GET local sur /oauth-callback simule la redirection du navigateur. Le GET
// WSL-side est joignable (c'est le passage Windows->WSL qui etait casse, pas le
// loopback intra-WSL) -> on valide le capteur {state->resolve} + l'echange + le
// passage a "connected", sans dependre du forwarding.
//
// FALSIFIABLE (regle 9) : sous oauth-callback-muet, le pont avale le retour ->
// jamais "connected" (O2 rougit). Cf test-falsification.mjs (OAUTH-CALLBACK) +
// scripts test:oauth*. A SEC : aucun reseau externe, aucune session SDK.
import { spawn } from "node:child_process";
import http from "node:http";
import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEVBRIDGE = path.join(__dirname, "src/dev-bridge.mjs");
const WS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "roster-oauthcb-"));
const PONT_PORT = 8900 + Math.floor(Math.random() * 80); // jamais 8790 (prod)

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

// --- Stub du token endpoint Google (echangerCode POST y aboutit) ---------------
let stubHits = 0;
const stub = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/token") {
    stubHits++;
    req.on("data", () => {});
    req.on("end", () => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ access_token: "fake-access", refresh_token: "fake-refresh", expires_in: 3600 }));
    });
  } else {
    res.writeHead(404);
    res.end();
  }
});
const STUB_PORT = await new Promise((r) => stub.listen(0, "127.0.0.1", () => r(stub.address().port)));

// --- Client OAuth factice : token_uri -> stub -----------------------------------
const CLIENT = path.join(WS_DIR, "client.json");
fs.writeFileSync(
  CLIENT,
  JSON.stringify({
    installed: {
      client_id: "fake-client-id.apps.googleusercontent.com",
      client_secret: "fake-secret",
      auth_uri: "https://accounts.google.com/o/oauth2/auth",
      token_uri: `http://127.0.0.1:${STUB_PORT}/token`,
      redirect_uris: ["http://127.0.0.1"],
    },
  }),
);

// --- Boot du pont (spawn le superviseur) ---------------------------------------
const proc = spawn("node", [DEVBRIDGE], {
  stdio: ["ignore", "inherit", "inherit"],
  env: {
    ...process.env,
    ROSTER_WORKSPACE: WS_DIR,
    ROSTER_BRIDGE_PORT: String(PONT_PORT),
    ROSTER_BRIDGE_HOST: "127.0.0.1",
    BERLIOZ_OAUTH_CLIENT: CLIENT,
  },
});

function attendrePort(port, timeoutMs = 15000) {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    const essai = () => {
      const s = net.connect(port, "127.0.0.1");
      s.once("connect", () => {
        s.destroy();
        resolve();
      });
      s.once("error", () => {
        s.destroy();
        if (Date.now() - t0 > timeoutMs) reject(new Error("pont ne demarre pas"));
        else setTimeout(essai, 200);
      });
    };
    essai();
  });
}

await attendrePort(PONT_PORT);

// --- Client WS (RPC + evenements) ----------------------------------------------
const ws = new WebSocket(`ws://127.0.0.1:${PONT_PORT}`);
let idc = 1;
const pend = new Map();
const attentesEvent = [];
await new Promise((res, rej) => {
  ws.on("open", res);
  ws.on("error", rej);
});
ws.on("message", (data) => {
  for (const ligne of String(data).split("\n").filter(Boolean)) {
    let m;
    try {
      m = JSON.parse(ligne);
    } catch {
      continue;
    }
    if (typeof m.id === "number" && pend.has(m.id)) {
      const p = pend.get(m.id);
      pend.delete(m.id);
      m.ok ? p.res(m.result) : p.rej(new Error(m.error?.message ?? "echec"));
    } else if (m.event) {
      for (const a of attentesEvent.slice()) if (a.pred(m)) { attentesEvent.splice(attentesEvent.indexOf(a), 1); a.res(m); }
    }
  }
});
const rpc = (method, params) =>
  new Promise((res, rej) => {
    const i = idc++;
    pend.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
const attendreEvent = (pred, timeoutMs = 8000) =>
  new Promise((res) => {
    const a = { pred, res: (m) => res(m) };
    attentesEvent.push(a);
    setTimeout(() => {
      const i = attentesEvent.indexOf(a);
      if (i >= 0) attentesEvent.splice(i, 1);
      res(null); // timeout -> null (pas d'evenement)
    }, timeoutMs);
  });

// GET local sur /oauth-callback (simule la redirection du navigateur).
function callback(query) {
  return new Promise((resolve, reject) => {
    http
      .get(`http://127.0.0.1:${PONT_PORT}/oauth-callback?${query}`, (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => resolve({ status: res.statusCode, body }));
      })
      .on("error", reject);
  });
}

try {
  // O1 : au depart, non connecte.
  check((await rpc("agenda.status")).etat === "absent", "O1: etat initial = absent (non connecte)");

  // O2 : connect -> url avec state + redirect sur le pont ; le retour connecte.
  const { url } = await rpc("agenda.connect");
  const state = new URL(url).searchParams.get("state");
  check(!!state, "O2: agenda.connect rend un state");
  check(
    decodeURIComponent(new URL(url).searchParams.get("redirect_uri") || "") ===
      `http://127.0.0.1:${PONT_PORT}/oauth-callback`,
    "O2: redirect_uri = pont/oauth-callback (pas de port ephemere)",
  );
  const attente = attendreEvent((m) => m.event === "agenda.changed");
  const rep = await callback(`code=FAKECODE&state=${state}`);
  check(rep.status === 200 && /consentement recu/.test(rep.body), "O2: le pont rend la page de confirmation");
  await attente;
  const st2 = await rpc("agenda.status");
  check(st2.etat === "connected", "O2: apres le retour, etat = connected (capteur -> echange -> stockage)");
  check(stubHits >= 1, "O2: l'echange de code a REELLEMENT frappe le token endpoint");

  // O3 : garde CSRF - un retour avec un state inconnu ne connecte pas.
  await rpc("agenda.disconnect");
  check((await rpc("agenda.status")).etat === "absent", "O3: apres disconnect, etat = absent");
  await rpc("agenda.connect"); // pose un capteur (nouveau state), qu'on n'utilise pas
  const attenteMauvais = attendreEvent((m) => m.event === "agenda.changed", 2500);
  await callback(`code=FAKECODE&state=STATE-QUI-NE-MATCHE-PAS`);
  await attenteMauvais;
  check((await rpc("agenda.status")).etat === "absent", "O3: un state non concordant ne connecte JAMAIS (garde CSRF)");
} finally {
  try { ws.close(); } catch {}
  proc.kill();
  stub.close();
  await new Promise((r) => setTimeout(r, 300));
  fs.rmSync(WS_DIR, { recursive: true, force: true });
}

console.log(
  echecs === 0
    ? "\nOAUTH-CALLBACK : O1-O3 = PASS (a sec, sans Google ni navigateur Windows)"
    : `\nOAUTH-CALLBACK : ${echecs} echec(s)`,
);
process.exit(echecs === 0 ? 0 : 1);
