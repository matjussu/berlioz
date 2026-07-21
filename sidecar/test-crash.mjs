// Robustesse crash d'un agent : SIGKILL du process enfant en pleine vie ->
// le supervisor survit, l'UI est prevenue (agent.exit + agent.status
// stopped), et le restart reprend la MEME session (resume).
// Usage : node test-crash.mjs
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sup = spawn("node", [path.join(__dirname, "src/supervisor.mjs")], {
  stdio: ["pipe", "pipe", "inherit"],
});
const send = makeWriter(sup.stdin);

let nextId = 1;
const pending = new Map();
const events = [];
const waiters = [];
const rpc = (method, params) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    send({ id, method, params });
  });
const waitEvent = (pred, ms = 30_000) => {
  const hit = events.find(pred);
  if (hit) return Promise.resolve(hit);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout waitEvent")), ms);
    waiters.push({ pred, resolve, timer });
  });
};

const timeout = setTimeout(() => {
  console.error("TIMEOUT 180s");
  sup.kill();
  process.exit(1);
}, 180_000);

let ready;
const readyP = new Promise((r) => (ready = r));
readJsonLines(sup.stdout, (msg) => {
  if (typeof msg.id === "number") {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.ok) p.resolve(msg.result);
    else p.reject(new Error(msg.error.message));
    return;
  }
  events.push(msg);
  if (msg.event === "supervisor.ready") ready();
  for (const w of [...waiters]) {
    if (w.pred(msg)) {
      waiters.splice(waiters.indexOf(w), 1);
      clearTimeout(w.timer);
      w.resolve(msg);
    }
  }
});

await readyP;
// PREREQUIS EXPLICITE : l'espace neuf est VIDE (plus d'agent cree
// d'office au demarrage). Ce test declare donc l'agent dont il depend.
await rpc("agent.create", { slug: "main", name: "Main" });
const st1 = await rpc("agent.start", { agent: "main" });
await rpc("chat.send", { agent: "main", text: "Reponds juste OK." });
await waitEvent(
  (m) => m.event === "chat.stream" && m.params.payload.type === "result"
);
const sessionBefore = (await rpc("agent.status", { agent: "main" })).session_id;
console.log(`[crash-test] agent vivant pid=${st1.pid} session=${sessionBefore.slice(0, 8)}`);

// CRASH brutal du process enfant
process.kill(st1.pid, "SIGKILL");
const exitEvt = await waitEvent((m) => m.event === "agent.exit");
console.log(`[crash-test] agent.exit recu (code=${exitEvt.params.code})`);
const stEvt = await waitEvent(
  (m) => m.event === "agent.status" && m.params.status === "stopped"
);
assert.equal(stEvt.params.slug, "main", "l'UI voit le statut stopped");

// le supervisor survit au crash de l'enfant
const list = await rpc("agent.list");
assert.ok(Array.isArray(list), "supervisor vivant apres SIGKILL enfant");

// restart propre : meme session (resume), chat re-fonctionne
const st2 = await rpc("agent.start", { agent: "main" });
assert.notEqual(st2.pid, st1.pid, "nouveau process");
await rpc("chat.send", {
  agent: "main",
  text: "Reponds juste OK une seconde fois.",
});
await waitEvent(
  (m) =>
    m.event === "chat.stream" &&
    m.params.payload.type === "result" &&
    events.filter(
      (e) => e.event === "chat.stream" && e.params.payload.type === "result"
    ).length >= 2
);
const sessionAfter = (await rpc("agent.status", { agent: "main" })).session_id;
assert.equal(sessionAfter, sessionBefore, "resume : meme session apres crash");
console.log(`[crash-test] restart pid=${st2.pid} session=${sessionAfter.slice(0, 8)} (identique)`);

clearTimeout(timeout);
sup.stdin.end();
console.log("CRASH AGENT : PASS (isolation, statut UI, restart avec resume)");
