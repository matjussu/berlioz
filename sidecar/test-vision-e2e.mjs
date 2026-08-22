// LOT 1 + LOT 2 vision, e2e sur le SUPERVISOR REEL (process spawn, transports
// mockes, enfants vision-child sans SDK). Prouve les JONCTIONS que les vecteurs a
// sec n'atteignent pas :
//   LOT 1 : une photo Telegram descend jusqu'a l'enfant en BLOC image - l'enfant
//           recoit __vision.data (les pixels resolus depuis la ref au point de
//           livraison), pas une ref texte. L'inbox agent ne porte QUE la ref, zero
//           base64 (D2).
//   LOT 2 : l'enfant alice TRANSMET l'image a bob par le bus (ref seule dans le
//           payload). bob la recoit resolue (__vision.data fidele). Meme graphe
//           d'autorisation : SANS arete, le forward est REFUSE et bob ne recoit
//           rien (falsification du garde, regle 9).
//
// Usage : node test-vision-e2e.mjs

import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const MOCK = path.join(__dirname, "test/telegram-mock.mjs");
const FILE_MOCK = path.join(__dirname, "test/telegram-file-mock.mjs");
const CHILD = path.join(__dirname, "test/vision-child.mjs");
const FIXTURE = path.join(__dirname, "test/fixtures/photo.jpg");
const FIXTURE_B64 = Buffer.from(fs.readFileSync(FIXTURE)).toString("base64");
const TOKEN = "123456:TEST-TOKEN-FACTICE-ROSTER";
const CHAT = 111;

class Sup {
  constructor(extraEnv) {
    this.extraEnv = extraEnv;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
  }
  start(WS) {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: { ...process.env, ROSTER_WORKSPACE: WS, ROSTER_POLL_INTERVAL_MS: "200", ...this.extraEnv },
    });
    this.send = makeWriter(this.proc.stdin);
    readJsonLines(this.proc.stdout, (msg) => {
      if (typeof msg.id === "number") {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (p) (msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error.message)));
        return;
      }
      this.events.push(msg);
    });
    return this.wait((m) => m.event === "supervisor.ready", 10_000, "ready");
  }
  rpc(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }
  wait(pred, ms = 10_000, label = "") {
    const hit = this.events.find(pred);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout ${label}`)), ms);
      this.waiters.push({ pred, resolve, timer });
      const iv = setInterval(() => {
        const h = this.events.find(pred);
        if (h) {
          clearInterval(iv);
          clearTimeout(timer);
          resolve(h);
        }
      }, 50);
    });
  }
  async stop() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.on("exit", r));
  }
}

const journal = (WS, slug) => {
  const p = path.join(WS, `vision-${slug}.jsonl`);
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
};
const inbox = (WS, slug) => {
  const p = path.join(WS, "agents", slug, "bus", "inbox.jsonl");
  if (!fs.existsSync(p)) return "";
  return fs.readFileSync(p, "utf8");
};

async function waitJournal(WS, slug, pred, ms = 10_000, label = "") {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const j = journal(WS, slug);
    if (j.some(pred)) return j;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`timeout journal ${slug}: ${label}`);
}
const settle = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = false;
const check = (label, fn) => {
  try {
    fn();
    console.log(`${label}: PASS`);
  } catch (e) {
    failed = true;
    console.error(`${label}: FAIL -> ${e.message}`);
  }
};

async function amorcer(WS) {
  const s = new Sup({
    ROSTER_CHILD_PATH: CHILD,
    ROSTER_TG_TRANSPORT: MOCK,
    ROSTER_TG_FILE_TRANSPORT: FILE_MOCK,
    ROSTER_TG_MOCK_STATE: path.join(WS, "mock-state.json"),
    ROSTER_TEST_FORWARD_TO: "bob",
  });
  fs.writeFileSync(path.join(WS, "mock-state.json"), JSON.stringify({ updates: [], calls: [], sent: [], reactions: [] }) + "\n");
  await s.start(WS);
  await s.rpc("agent.create", { slug: "alice", name: "Alice" });
  await s.rpc("agent.create", { slug: "bob", name: "Bob" });
  await s.rpc("agent.start", { agent: "alice" });
  await s.rpc("agent.start", { agent: "bob" });
  await s.rpc("channel.create", { name: "al", agent: "alice", token: TOKEN });
  await s.rpc("channel.start", { connector: "al" });
  await s.rpc("channel.pairing.approve", { connector: "al", chat_id: CHAT });
  return s;
}

// L'etat mock DOIT porter calls/sent/reactions : le mock fait s.calls.push a
// chaque appel et jetterait sur un etat sans ces tableaux (meme forme que le
// mock.reset du pipeline).
const etatPhoto = () => ({
  updates: [
    {
      update_id: 10,
      message: {
        message_id: 611,
        date: 1_770_000_000,
        chat: { id: CHAT, type: "private" },
        from: { id: CHAT, first_name: "Matteo", username: "matjussu" },
        caption: "regarde cette photo",
        photo: [{ file_id: "ph_big", file_size: 5119 }],
      },
    },
  ],
  calls: [],
  sent: [],
  reactions: [],
});

// ---------- PHASE EDGE : arete alice-bob presente ----------
{
  const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-vision-e2e-edge-"));
  fs.writeFileSync(path.join(WS, "graphe.json"), JSON.stringify({ aretes: [["alice", "bob"]] }) + "\n");
  const s = await amorcer(WS);
  fs.writeFileSync(path.join(WS, "mock-state.json"), JSON.stringify(etatPhoto()) + "\n");

  const aliceJ = await waitJournal(
    WS,
    "alice",
    (e) => e.type === "bus-in" && e.etype === "channel-in" && e.ref && e.visionData,
    12_000,
    "alice recoit l'image resolue"
  );
  check("LOT1 e2e - alice VOIT l'image (bloc, pas ref texte) + ref presente", () => {
    const img = aliceJ.find((e) => e.type === "bus-in" && e.ref && e.visionData);
    assert.match(img.ref, /^img:[0-9a-f]{32}$/, "une ref opaque cote payload");
    assert.equal(img.visionData, FIXTURE_B64, "les octets resolus == la fixture (fidelite)");
  });
  check("LOT1 e2e - inbox agent ne porte QUE la ref, zero base64 (D2)", () => {
    const raw = inbox(WS, "alice");
    assert.ok(raw.includes("img:"), "la ref est bien persistee");
    assert.ok(!raw.includes(FIXTURE_B64), "aucune base64 dans inbox.jsonl");
  });
  check("LOT1 e2e - LIVRAISON UNIQUE : EXACTEMENT 1 channel-in pour le message photo (revision D1)", () => {
    const raw = inbox(WS, "alice");
    const chanIns = raw
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l))
      .filter((e) => e.type === "channel-in" && e.payload?.message_id === 611);
    assert.equal(chanIns.length, 1, `un seul channel-in pour la photo, recu ${chanIns.length}`);
    assert.ok(chanIns[0].payload.image?.ref, "et il porte l'image (pas un file_id-seul)");
  });

  const bobJ = await waitJournal(
    WS,
    "bob",
    (e) => e.type === "bus-in" && e.etype === "info" && e.from === "alice" && e.visionData,
    12_000,
    "bob recoit l'image transmise"
  );
  check("LOT2 e2e - bob recoit l'image transmise, resolue fidele (ref sur le bus)", () => {
    const got = bobJ.find((e) => e.type === "bus-in" && e.etype === "info" && e.visionData);
    assert.equal(got.from, "alice");
    assert.match(got.ref, /^img:/, "le bus a porte une ref");
    assert.equal(got.visionData, FIXTURE_B64, "round-trip base64 fidele de bout en bout");
  });
  await s.stop();
}

// ---------- PHASE NO-EDGE : aucune arete -> forward REFUSE ----------
{
  const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-vision-e2e-noedge-"));
  // pas de graphe.json => deny-by-default
  const s = await amorcer(WS);
  fs.writeFileSync(path.join(WS, "mock-state.json"), JSON.stringify(etatPhoto()) + "\n");

  // alice recoit bien l'image (Lot 1 marche independamment du graphe)...
  await waitJournal(
    WS,
    "alice",
    (e) => e.type === "bus-in" && e.ref && e.visionData,
    12_000,
    "alice recoit l'image (no-edge)"
  );
  // ...mais son forward est REFUSE (bus-result ok:false).
  const aliceJ = await waitJournal(
    WS,
    "alice",
    (e) => e.type === "bus-result" && e.ok === false,
    12_000,
    "forward alice refuse"
  );
  check("LOT2 FALSIF no-edge - le forward est refuse cote emetteur", () => {
    const refus = aliceJ.find((e) => e.type === "bus-result" && e.ok === false);
    assert.ok(refus, "alice a recu un refus");
    assert.match(String(refus.error || ""), /graphe|autoris|arete|refus|pair/i, "raison = graphe");
  });
  // Laisser le temps a un eventuel (mauvais) forward d'arriver, puis verifier que bob n'a RIEN.
  await settle(1500);
  check("LOT2 FALSIF no-edge - bob ne recoit AUCUNE image (pas de bypass)", () => {
    const bobJ = journal(WS, "bob");
    const fuite = bobJ.find((e) => e.type === "bus-in" && e.etype === "info" && (e.ref || e.visionData));
    assert.ok(!fuite, "bob ne doit rien recevoir sans arete");
  });
  await s.stop();
}

if (failed) {
  console.error("\nVISION E2E (Lot 1 + Lot 2 + falsif graphe) : FAIL");
  process.exit(1);
}
console.log("\nVISION E2E (Lot 1 livraison + Lot 2 forward + falsif no-edge) : PASS");
