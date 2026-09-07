// SONDE JETABLE (Lot 0, ordre 2026-09-07-1031). Harness Node qui reproduit ce
// que le MOTEUR ferait : lancer python.exe (interop) sur le pont stdio, et
// mesurer S1. Aucune dependance (child_process + crypto natifs).
//
// Usage:
//   node harness.mjs            -> demarrage + latence + charge 2 Mo, puis quitte
//   node harness.mjs --survive <sec>  -> garde le pont vivant, ping/60s, log survie
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createInterface } from "node:readline";
import { execSync } from "node:child_process";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const SCRIPT = path.join(HERE, "pont-mesure.py");
// Forme canonique : chemin Windows UNC via wslpath -w (independant du cwd).
const WINSCRIPT = execSync(`wslpath -w ${JSON.stringify(SCRIPT)}`).toString().trim();

const surviveIdx = process.argv.indexOf("--survive");
const surviveSec = surviveIdx >= 0 ? parseInt(process.argv[surviveIdx + 1] || "1800", 10) : 0;

function now() { return Number(process.hrtime.bigint()) / 1e6; } // ms

const t0 = now();
const child = spawn("python.exe", [WINSCRIPT], { stdio: ["pipe", "pipe", "pipe"] });
const rl = createInterface({ input: child.stdout });

let stderrBuf = "";
child.stderr.on("data", (d) => { stderrBuf += d.toString(); });
child.on("error", (e) => { console.error("SPAWN ERROR:", e.message); process.exit(2); });

const waiters = new Map(); // id -> {resolve, tSent}
let readyResolve;
const readyP = new Promise((r) => (readyResolve = r));

rl.on("line", (raw) => {
  const s = raw.replace(/\r$/, "").trim();
  if (!s) return;
  let msg;
  try { msg = JSON.parse(s); } catch { return; }
  if (msg.ready) { readyResolve(msg); return; }
  const w = waiters.get(msg.id);
  if (w) { waiters.delete(msg.id); w.resolve(msg); }
});

let nextId = 1;
function call(method, params) {
  const id = nextId++;
  const tSent = now();
  return new Promise((resolve) => {
    waiters.set(id, { resolve: (m) => resolve({ ...m, _rtt: now() - tSent }) });
    child.stdin.write(JSON.stringify({ id, method, params }) + "\n");
  });
}

function stats(arr) {
  const a = [...arr].sort((x, y) => x - y);
  const q = (p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
  return { min: a[0], median: q(0.5), p90: q(0.9), max: a[a.length - 1] };
}

const ready = await readyP;
const tReady = now();
console.log(JSON.stringify({
  mesure: "S1-demarrage",
  cold_start_ms: +(tReady - t0).toFixed(1),
  pont_pid: ready.pid, py: ready.py,
  winscript: WINSCRIPT,
}));

// --- Latence aller-retour : 30 pings ---
const rtts = [];
for (let i = 0; i < 30; i++) {
  const r = await call("ping");
  rtts.push(r._rtt);
}
console.log(JSON.stringify({ mesure: "S1-latence-ping", n: 30, rtt_ms: stats(rtts) }));

// --- Charge 2 Mo PNG-like base64, integrite ---
const N = 2_000_000;
const rb = await call("blob", { n: N });
const decoded = Buffer.from(rb.b64, "base64");
const shaLocal = createHash("sha256").update(decoded).digest("hex");
console.log(JSON.stringify({
  mesure: "S1-charge-2Mo",
  n_octets: N,
  b64_len: rb.b64_len,
  decode_len: decoded.length,
  aller_retour_ms: +rb._rtt.toFixed(1),
  sha_pont: rb.sha256,
  sha_local: shaLocal,
  integre: rb.sha256 === shaLocal && decoded.length === N,
}));

if (!surviveSec) {
  await call("bye");
  rl.close();
  child.stdin.end();
  if (stderrBuf.trim()) console.log(JSON.stringify({ stderr: stderrBuf.trim().slice(0, 500) }));
  process.exit(0);
}

// --- Survie : ping toutes les 60 s pendant surviveSec, log chaque tick ---
console.log(JSON.stringify({ mesure: "S1-survie-debut", cible_sec: surviveSec, t: new Date().toISOString() }));
const start = Date.now();
let ticks = 0, fails = 0;
while ((Date.now() - start) / 1000 < surviveSec) {
  await new Promise((r) => setTimeout(r, 60_000));
  const r = await Promise.race([
    call("ping"),
    new Promise((res) => setTimeout(() => res({ ok: false, timeout: true }), 5000)),
  ]);
  ticks++;
  if (!r.ok) fails++;
  console.log(JSON.stringify({
    mesure: "S1-survie-tick", tick: ticks,
    elapsed_s: Math.round((Date.now() - start) / 1000),
    ok: !!r.ok, rtt_ms: r._rtt ? +r._rtt.toFixed(1) : null,
    alive: child.exitCode === null,
  }));
}
console.log(JSON.stringify({
  mesure: "S1-survie-fin", ticks, fails,
  survecu: child.exitCode === null, exitCode: child.exitCode,
  t: new Date().toISOString(),
}));
await call("bye");
rl.close();
child.stdin.end();
process.exit(0);
