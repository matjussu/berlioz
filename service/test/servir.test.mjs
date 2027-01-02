import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { ouvrirFenetres } from "../src/fenetre.mjs";
import { jetable, monter } from "./faux.mjs";

const JETON = "j".repeat(48);

async function ouvrir(fenetre) {
  const f = await ouvrirFenetres({ port: 0, jeton: JETON, agents: monter().agents, etat: async () => ({}), fenetre });
  // Par `http` et une socket nue : `fetch` nettoierait les chemins avant de les envoyer.
  const demander = (chemin, method = "GET") => new Promise((ok, non) => {
    http.request({ host: "127.0.0.1", port: f.port, path: chemin, method }, (r) => {
      let corps = "";
      r.setEncoding("utf8").on("data", (d) => { corps += d; }).on("end", () => ok({ code: r.statusCode, entetes: r.headers, corps }));
    }).on("error", non).end();
  });
  const brut = (ligne) => new Promise((ok, non) => {
    let recu = "";
    const s = net.connect(f.port, "127.0.0.1", () => s.write(`${ligne}\r\nHost: x\r\nConnection: close\r\n\r\n`));
    s.setEncoding("utf8").on("data", (d) => { recu += d; }).on("end", () => ok(recu)).on("error", non);
  });
  return { f, demander, brut };
}

function construire() {
  const racine = jetable("berlioz-fenetre-");
  const d = path.join(racine, "dist-v2");
  fs.mkdirSync(path.join(d, "assets"), { recursive: true });
  const poser = (f, t) => fs.writeFileSync(path.join(d, f), t);
  poser("v2.html", "<title>Berlioz</title>");
  poser("assets/a-1.js", "export {}");
  // Tout ce qui suit existe et porte SECRET : seul le refus empeche de le lire.
  for (const f of ["../secret.js", "../secret.html", "service.json", "a.map", ".cache.js", "sans-extension", "assets/notes.txt"]) poser(f, "SECRET");
  fs.mkdirSync(path.join(racine, "dist-v2-autre"));
  poser("../dist-v2-autre/x.js", "SECRET");
  fs.symlinkSync(path.join(racine, "secret.js"), path.join(d, "assets", "lien.js"));
  fs.symlinkSync(racine, path.join(d, "dehors"));
  fs.mkdirSync(path.join(d, "dossier.js"));
  return d;
}

test("la fenetre est servie, en lecture seulement", async () => {
  const { f, demander } = await ouvrir(`${construire()}/`);
  try {
    const page = await demander(`/?jeton=${JETON}`);
    assert.deepEqual([page.code, page.corps, page.entetes["content-type"], page.entetes["cache-control"], page.entetes["referrer-policy"]],
      [200, "<title>Berlioz</title>", "text/html; charset=utf-8", "no-store", "no-referrer"]);
    assert.equal(page.entetes["content-security-policy"], "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; " +
      `img-src 'self' data:; connect-src ws://127.0.0.1:${f.port} http://127.0.0.1:${f.port}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`);
    const js = await demander("/assets/a-1.js");
    assert.deepEqual([js.code, js.entetes["content-type"], js.entetes["cache-control"]], [200, "text/javascript; charset=utf-8", "max-age=31536000, immutable"]);
    const tete = await demander("/v2.html", "HEAD");
    assert.deepEqual([tete.code, tete.corps, tete.entetes["content-length"]], [200, "", "22"]);
    for (const m of ["POST", "PUT", "DELETE", "OPTIONS", "PATCH"]) assert.equal((await demander("/", m)).code, 405, m);
  } finally {
    f.fermer();
  }
});

test("rien d'autre ne sort : chemins, liens, encodages, extensions, jeton", async () => {
  const { f, demander, brut } = await ouvrir(construire());
  try {
    const refuses = [
      "/../secret.js", "/assets/../../secret.js", "/%2e%2e/secret.js", "/..%2fsecret.js", "/assets/..%2f..%2fsecret.js", "/%2e%2e%2fsecret.html",
      "/%252e%252e%252fsecret.js", "/..%5csecret.js", "//secret.js", "/..%2fdist-v2-autre%2fx.js", "/assets/lien.js", "/dehors/secret.js", "/dossier.js",
      "/service.json", "/a.map", "/.cache.js", "/sans-extension", "/assets/notes.txt", "/assets/", "/assets", "/a-1.js%00.html", "/v2.html%00", "/%", "/%ff.js",
      "/etc/passwd", "/__berlioz/service.json", `/service.json?jeton=${JETON}`,
    ];
    for (const c of refuses) {
      const r = await demander(c);
      assert.deepEqual([r.code, /SECRET/.test(r.corps)], [404, false], c);
    }
    for (const l of ["GET /../secret.js HTTP/1.1", "GET ../secret.js HTTP/1.1", "GET file:///etc/passwd HTTP/1.1", "GET http://x/..%2fsecret.js HTTP/1.1"]) {
      const r = await brut(l);
      assert.match(r, /^HTTP\/1\.1 40[04]/, l);
      assert.doesNotMatch(r, /SECRET|root:/, l);
    }
    // Le jeton n'est dans aucune reponse, meme pour qui le connait deja.
    for (const c of ["/", `/?jeton=${JETON}`, `/absent?jeton=${JETON}`]) {
      const r = await demander(c);
      assert.ok(!JSON.stringify(r).includes(JETON), c);
    }
    assert.equal((await demander("/")).code, 200);
  } finally {
    f.fermer();
  }
});

test("le port n'ecoute que sur cette machine ; fenetre pas construite : dit", async () => {
  const { f, demander } = await ouvrir("/absent/dist-v2");
  try {
    const r = await demander("/");
    assert.deepEqual([r.code, /window is missing/.test(r.corps)], [404, true]);
    const autres = Object.values(os.networkInterfaces()).flat().filter((i) => i.family === "IPv4" && !i.internal).map((i) => i.address);
    for (const host of autres) {
      const ouvert = await new Promise((ok) => {
        const s = net.connect({ host, port: f.port, timeout: 1000 }, () => { s.destroy(); ok(true); });
        s.on("error", () => ok(false)).on("timeout", () => { s.destroy(); ok(false); });
      });
      assert.equal(ouvert, false, host);
    }
  } finally {
    f.fermer();
  }
});
