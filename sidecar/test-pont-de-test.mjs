// FALSIFICATION du pont de test isole (BACKLOG 6.17, regle 9).
//
// Deux proprietes garanties, cassees deliberement ici pour prouver qu'elles
// savent rougir :
//   1. Le helper REFUSE un port de production (8790/8792). Levier : on FORCE
//      le port, on exige la levee - et on prouve qu'aucun pont n'est spawn.
//   2. La garde statique DETECTE un vecteur qui reintroduit `fuser -k 8790`.
//      Controle positif : un contenu synthetique fautif DOIT etre vu, sinon
//      la garde serait verte a vide (le digest de la chaine vide du 20/07).
//
// A SEC : aucun pont reel n'est demarre (la garde du helper leve AVANT le
// spawn), aucune session SDK. Le vecteur ne touche donc jamais 8790/8792 : il
// peut tourner pendant que la production sert ces ports.

import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import fs from "node:fs";

import {
  garderPortProd,
  demarrerPontDeTest,
  PORTS_PRODUCTION,
} from "../verify/pont-de-test.mjs";
import {
  lignesFautives,
  scannerRepertoire,
} from "../verify/garde-ports-prod.mjs";
import { freePort } from "../../.claude/verify-kit/harness.mjs";

const VERIFY_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "verify");

// --------------------------------------------------------------------------
// 1. La GARDE du helper : viser la prod leve, viser un port haut passe.
// --------------------------------------------------------------------------
test("G1: garderPortProd leve sur 8790 et 8792", () => {
  for (const p of PORTS_PRODUCTION) {
    assert.throws(() => garderPortProd(p), /production interdit/, `${p} aurait du lever`);
  }
});

test("G2: garderPortProd laisse passer un port de test, et rend un nombre", () => {
  assert.equal(garderPortProd(18790), 18790);
  assert.equal(garderPortProd("18790"), 18790); // '18790' n'est pas 8790
});

test("G3 (falsification): demarrerPontDeTest FORCE sur 8790 rejette, sans spawn", async () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "pont-falsif-"));
  try {
    await assert.rejects(
      () => demarrerPontDeTest({ workspace: ws, portForce: 8790 }),
      /production interdit/,
      "forcer le port de la prod aurait du lever"
    );
    // et sur le port mobile de la prod aussi
    await assert.rejects(
      () => demarrerPontDeTest({ workspace: ws, portForce: 8792 }),
      /production interdit/
    );
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test("G4: demarrerPontDeTest exige un workspace (pas de pont anonyme)", async () => {
  await assert.rejects(() => demarrerPontDeTest({}), /workspace obligatoire/);
});

// --------------------------------------------------------------------------
// 2. La GARDE statique : elle sait rougir (controle positif) et ne se trompe
//    pas de cible (bornes de mot, URL non amputee, commentaire ignore).
// --------------------------------------------------------------------------
test("S1 (controle positif): un fuser -k 8790 synthetique EST detecte", () => {
  const hits = lignesFautives('execSync("fuser -k 8790/tcp 2>/dev/null");');
  assert.equal(hits.length, 1, "la garde n'a pas vu un kill de prod flagrant");
  assert.equal(hits[0].motif, "fuser-kill");
  assert.equal(hits[0].port, "8790");
});

test("S2 (controle positif): ws://localhost:8790 n'est PAS masque comme commentaire", () => {
  // le strip de commentaire ne doit pas couper `://` ; sinon le cas central
  // (front pointant la prod en dur) deviendrait invisible.
  const hits = lignesFautives('const ws = new WebSocket("ws://localhost:8790");');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].motif, "ws-en-dur");
  // et la forme 127.0.0.1 aussi
  assert.equal(lignesFautives('new WebSocket("ws://127.0.0.1:8792")').length, 1);
});

test("S3 (controle positif): la liste de kill [8790, 8792] est detectee", () => {
  const hits = lignesFautives("for (const port of [8790, 8792]) execSync(`fuser -k ${port}/tcp`);");
  assert.ok(hits.length >= 1, "le kill double-port de mobile-tailnet doit etre vu");
  assert.equal(hits[0].motif, "kill-array");
});

test("S4 (anti faux positif): 18790 n'est PAS pris pour 8790", () => {
  assert.equal(lignesFautives("const PORT_PONT = await freePort(18790);").length, 0);
});

test("S5 (anti faux positif): un commentaire mentionnant fuser -k 8790 est ignore", () => {
  assert.equal(lignesFautives("// il faisait fuser -k 8790/tcp, comme 30 autres").length, 0);
  assert.equal(lignesFautives("  //   3 h, port 8790 explique ici").length, 0);
});

// CONTROLES NEGATIFS = la frontiere danger/legitime, verrouillee. Une garde
// qui rougirait sur une sonde de sante ferait convertir a tort du code correct
// (le faux rouge qui fait casser du bon). On exige donc qu'elle se TAISE sur
// les references legitimes mesurees dans le depot.
test("S6 (frontiere): une sonde HTTP GET de la prod (berlioz-debout) n'est PAS flaggee", () => {
  assert.equal(lignesFautives('{ nom: "pont", url: "http://127.0.0.1:8790/", attendu: 426 },').length, 0);
  assert.equal(lignesFautives('{ nom: "mobile", url: "http://127.0.0.1:8792/", attendu: 200 },').length, 0);
});

test("S7 (frontiere): le defaut surchargeable ROSTER_MOBILE_PORT || 8792 n'est PAS flagge", () => {
  assert.equal(lignesFautives("const PORT_MOBILE = Number(process.env.ROSTER_MOBILE_PORT || 8792);").length, 0);
});

test("S8 (frontiere): une assertion comparant une URL mobile (:8792/) n'est PAS un kill", () => {
  assert.equal(lignesFautives("allume.url === `http://${det.ipv4}:8792/`,").length, 0);
});

test("S9 (anti faux positif): le port sentinelle 8791 n'est jamais flagge", () => {
  assert.equal(lignesFautives('const PORTE = "http://127.0.0.1:8791";').length, 0);
});

// --------------------------------------------------------------------------
// 3. Le VERDICT de fond : apres conversion, AUCUN vecteur ne vise la prod.
//    (Rouge tant que les 30 ne sont pas convertis : c'est la garde qui bite.)
// --------------------------------------------------------------------------
test("V1: aucun vecteur de verify/ ne reference un port de production", () => {
  const fautifs = scannerRepertoire(VERIFY_DIR);
  const detail = fautifs
    .map((f) => `${f.fichier}: ${f.hits.map((h) => `${h.ligne}[${h.motif}]`).join(", ")}`)
    .join("\n  ");
  assert.equal(fautifs.length, 0, `des vecteurs visent encore la prod :\n  ${detail}`);
});

// --------------------------------------------------------------------------
// 4. freePort ne rend jamais un port de production.
// --------------------------------------------------------------------------
test("F1: freePort(18790) rend un port hors prod, et la garde l'accepte", async () => {
  const p = await freePort(18790);
  assert.ok(!PORTS_PRODUCTION.includes(p), `freePort a rendu un port de prod : ${p}`);
  assert.equal(garderPortProd(p), p);
});
