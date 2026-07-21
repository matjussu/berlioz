// Harnais CLI multi-agent (sans GUI) : cree l'agent "dev", demarre main +
// dev, envoie un message a CHACUN en parallele et verifie deux sessions SDK
// independantes. Usage : node test-multi.mjs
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
const rpc = (method, params) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    send({ id, method, params });
  });

const state = {
  main: { text: "", sessionId: null, result: null, firstDelta: null },
  dev: { text: "", sessionId: null, result: null, firstDelta: null },
};
let done;
const allDone = new Promise((r) => (done = r));

const timeout = setTimeout(() => {
  console.error("TIMEOUT 180s");
  sup.kill();
  process.exit(1);
}, 180_000);

readJsonLines(sup.stdout, (msg) => {
  if (typeof msg.id === "number") {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.ok) p.resolve(msg.result);
    else p.reject(new Error(msg.error.message));
    return;
  }
  if (msg.event === "chat.stream") {
    const { agent, payload: p } = msg.params;
    const s = state[agent];
    if (!s) return;
    if (p.type === "system" && p.subtype === "init") s.sessionId = p.session_id;
    if (
      p.type === "stream_event" &&
      p.event?.type === "content_block_delta" &&
      p.event.delta?.text
    ) {
      if (!s.firstDelta) s.firstDelta = Date.now();
      s.text += p.event.delta.text;
    }
    if (p.type === "result") {
      s.result = p.subtype;
      console.log(`[${agent}] result=${p.subtype} duration=${p.duration_ms}ms`);
      if (state.main.result && state.dev.result) done();
    }
  }
});

await new Promise((r) => {
  const iv = setInterval(() => {
    // supervisor.ready arrive avant toute reponse rpc : on ping via agent.list
    rpc("agent.list").then(() => {
      clearInterval(iv);
      r();
    }).catch(() => {});
  }, 200);
});

// PREREQUIS EXPLICITE : l'espace neuf est VIDE (plus d'agent cree
// d'office au demarrage). Ce test declare les deux agents qu'il compare.
await rpc("agent.create", {
  slug: "main",
  name: "Main",
  description: "Agent principal du POC Roster : assistant generaliste.",
  claude_md:
    "# Agent Main - Roster POC\n\nTu es Main, l'agent principal de l'espace Roster.\nTu reponds en francais, de facon concise et directe.\nStyle sobre : pas d'emoji, pas de tiret long.\n",
});
await rpc("agent.create", {
  slug: "dev",
  name: "Dev",
  description: "Agent developpeur du POC : questions techniques et code.",
  claude_md:
    "# Agent Dev - Roster POC\n\nTu es Dev, l'agent developpeur de l'espace Roster.\nTu reponds en francais, techniquement et brievement.\nStyle sobre : pas d'emoji, pas de tiret long.\n",
});
await rpc("agent.start", { agent: "main" });
await rpc("agent.start", { agent: "dev" });
console.log("[harnais] main + dev demarres, envoi concurrent...");

const t0 = Date.now();
await rpc("chat.send", {
  agent: "main",
  text: "Reponds en une phrase exactement : qui es-tu et quel est ton role ?",
});
await rpc("chat.send", {
  agent: "dev",
  text: "Reponds en une phrase exactement : qui es-tu et quel est ton role ?",
});
await allDone;
clearTimeout(timeout);

assert.equal(state.main.result, "success", "main doit repondre success");
assert.equal(state.dev.result, "success", "dev doit repondre success");
assert.ok(state.main.sessionId && state.dev.sessionId, "2 session ids presents");
assert.notEqual(state.main.sessionId, state.dev.sessionId, "sessions distinctes");
assert.match(state.main.text, /Main/i, "main se presente comme Main");
assert.match(state.dev.text, /Dev/i, "dev se presente comme Dev");

const overlap =
  Math.min(state.main.firstDelta ?? Infinity, state.dev.firstDelta ?? Infinity) <
  Math.max(state.main.firstDelta ?? 0, state.dev.firstDelta ?? 0);
console.log(`[main] session=${state.main.sessionId.slice(0, 8)} : ${state.main.text.trim()}`);
console.log(`[dev]  session=${state.dev.sessionId.slice(0, 8)} : ${state.dev.text.trim()}`);
console.log(`[harnais] total ${Date.now() - t0} ms, streams entrelaces=${overlap}`);

const list = await rpc("agent.list");
console.log("[harnais] agent.list:", list.map((a) => `${a.slug}=${a.status}`).join(" "));
sup.stdin.end();
console.log("MULTI-AGENT : PASS (2 sessions SDK paralleles, 2 personas)");
