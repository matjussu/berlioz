// Vecteur TOUJOURS ALLUME - un canal ecoute sans qu'on le demarre a la main.
//
// Lot B du chantier REGLAGES/CANAUX (28/08). Avant : un canal cree restait
// "cree, non demarre" jusqu'a un geste manuel, et ne survivait PAS au restart
// comme poller (la sequence de boot n'appelait aucun startConnector). Le
// "toujours allume" voulu par Matteo tient a deux mecanismes :
//   - a la CREATION, le canal ecoute aussitot (best-effort : un echec de
//     demarrage ne fait pas echouer la creation) ;
//   - au BOOT, chaque canal present sur le disque est repris (comme la vue
//     mobile l'est si elle etait allumee).
// channel.stop reste un verbe INTERNE (rotation/409/suppression) - pas retire.
//
// G-toujours-allume : un message a un canal JAMAIS demarre a la main arrive.
// Levier canal-no-boot-autostart : neutralise l'autostart (creation ET boot)
// -> le canal reste muet -> le temoin rougit.
//
// Usage : node test-canal-toujours-allume.mjs

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const MOCK = path.join(__dirname, "test/telegram-mock.mjs");
const TOKEN = "123456:TEST-TOKEN-FACTICE-ALLUME";
const CHAT = 111;

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

class Sup {
  constructor(state, ws, extraEnv = {}) {
    this.state = state;
    this.ws = ws;
    this.extraEnv = extraEnv;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
  }
  start() {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: {
        ...process.env,
        ROSTER_WORKSPACE: this.ws,
        ROSTER_TG_TRANSPORT: MOCK,
        ROSTER_TG_MOCK_STATE: this.state,
        ROSTER_CANAL_SANS_BOUCLE: "1",
        ...this.extraEnv,
      },
    });
    this.send = makeWriter(this.proc.stdin);
    readJsonLines(this.proc.stdout, (msg) => {
      if (typeof msg.id === "number") {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.ok) p.resolve(msg.result);
        else p.reject(new Error(msg.error.message));
        return;
      }
      this.events.push(msg);
      for (const w of [...this.waiters]) {
        if (w.pred(msg)) {
          this.waiters.splice(this.waiters.indexOf(w), 1);
          clearTimeout(w.timer);
          w.resolve(msg);
        }
      }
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
    });
  }
  async stop() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.on("exit", r));
  }
}

const resetMock = (state, extra = {}) =>
  fs.writeFileSync(state, JSON.stringify({ updates: [], calls: [], sent: [], ...extra }, null, 2) + "\n");
const msgUpdate = (updateId, chatId, text) => ({
  update_id: updateId,
  message: {
    message_id: 500 + updateId,
    date: 1_770_000_000,
    chat: { id: chatId, type: "private" },
    from: { id: chatId, first_name: "Matteo", username: "matjussu" },
    text,
  },
});
const inbox = (ws, slug) => {
  const p = path.join(ws, "agents", slug, "bus", "inbox.jsonl");
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
};
const listeCanaux = async (s) => (await s.rpc("channel.list", undefined)) ?? [];
const estDemarre = (liste, slug) => liste.find((c) => c.slug === slug)?.started === true;

// ============================================================
// B1 : channel.create AUTO-DEMARRE (creation -> canal vivant, sans geste start)
// ============================================================
{
  const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-allume-b1-"));
  const STATE = path.join(WS, "mock-state.json");
  resetMock(STATE);
  const s = new Sup(STATE, WS);
  try {
    await s.start();
    await s.rpc("agent.create", { slug: "assistant", name: "Assistant" });
    // creation SEULE - AUCUN channel.start
    const cree = await s.rpc("channel.create", { name: "test", agent: "assistant", token: TOKEN });
    check(cree?.started === true, `B1: channel.create rend started:true (auto-demarre a la creation) (${JSON.stringify(cree)})`);
    const liste = await listeCanaux(s);
    check(estDemarre(liste, "tg:test"), "B1: channel.list voit le canal DEMARRE sans geste start");

    // un message arrive REELLEMENT (le canal ecoute), chat appaire directement
    await s.rpc("channel.pairing.approve", { connector: "test", chat_id: CHAT });
    resetMock(STATE, { updates: [msgUpdate(10, CHAT, "bonjour, jamais demarre a la main")] });
    let pollOk = true;
    try {
      await s.rpc("channel.poll", { connector: "test" });
    } catch (e) {
      pollOk = false;
      console.log(`    (channel.poll a jete : ${e.message})`);
    }
    const box = inbox(WS, "assistant").filter((e) => e.type === "channel-in");
    check(
      pollOk && box.length === 1 && box[0].payload.text === "bonjour, jamais demarre a la main",
      `B1: un message arrive a l'agent sans qu'on ait demarre le canal a la main (${box.length} en inbox)`
    );
  } finally {
    await s.stop();
    fs.rmSync(WS, { recursive: true, force: true });
  }
}

// ============================================================
// B2 : AUTO-START AU BOOT (le canal ecoute apres un restart, sans geste)
// ============================================================
{
  const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-allume-b2-"));
  const STATE = path.join(WS, "mock-state.json");
  resetMock(STATE);
  // Session 1 : creer le canal, puis couper le superviseur.
  const s1 = new Sup(STATE, WS);
  await s1.start();
  await s1.rpc("agent.create", { slug: "assistant", name: "Assistant" });
  await s1.rpc("channel.create", { name: "test", agent: "assistant", token: TOKEN });
  await s1.rpc("channel.pairing.approve", { connector: "test", chat_id: CHAT });
  await s1.stop();

  // Session 2 : REDEMARRAGE. Aucun channel.start manuel.
  const s2 = new Sup(STATE, WS);
  try {
    await s2.start();
    const liste = await listeCanaux(s2);
    check(estDemarre(liste, "tg:test"), "B2: apres un restart, le canal est DEMARRE au boot sans geste manuel");

    resetMock(STATE, { updates: [msgUpdate(20, CHAT, "toujours la apres reboot")] });
    let pollOk = true;
    try {
      await s2.rpc("channel.poll", { connector: "test" });
    } catch (e) {
      pollOk = false;
      console.log(`    (channel.poll a jete : ${e.message})`);
    }
    const box = inbox(WS, "assistant").filter((e) => e.type === "channel-in");
    check(
      pollOk && box.some((e) => e.payload.text === "toujours la apres reboot"),
      `B2: un message arrive apres reboot sans geste start (${box.length} en inbox)`
    );
  } finally {
    await s2.stop();
    fs.rmSync(WS, { recursive: true, force: true });
  }
}

// ============================================================
// B3 : FALSIFICATION (regle 9) - la garantie a des dents.
// Sous canal-no-boot-autostart, l'autostart (creation ET boot) est neutralise :
// le canal cree reste "non demarre", channel.poll jette "connecteur inconnu",
// le message ne peut PAS arriver -> le temoin de B1/B2 rougirait.
// ============================================================
{
  const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-allume-b3-"));
  const STATE = path.join(WS, "mock-state.json");
  resetMock(STATE);
  const s = new Sup(STATE, WS, { ROSTER_SABOTAGE: "canal-no-boot-autostart" });
  try {
    await s.start();
    await s.rpc("agent.create", { slug: "assistant", name: "Assistant" });
    const cree = await s.rpc("channel.create", { name: "test", agent: "assistant", token: TOKEN });
    check(cree?.started === false, `B3 (falsification): sous le levier, channel.create ne demarre PAS (started:false) (${JSON.stringify(cree)})`);
    const liste = await listeCanaux(s);
    check(!estDemarre(liste, "tg:test"), "B3 (falsification): channel.list voit le canal NON demarre");
    let jete = false;
    try {
      await s.rpc("channel.poll", { connector: "test" });
    } catch {
      jete = true;
    }
    check(jete, "B3 (falsification): channel.poll jette (connecteur inconnu) - le message ne peut PAS arriver");
  } finally {
    await s.stop();
    fs.rmSync(WS, { recursive: true, force: true });
  }
}

// ============================================================
// B4 : idempotence same-slug + verrou 1-token=1-poller PRESERVE (anti-409)
// ============================================================
{
  const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-allume-b4-"));
  const STATE = path.join(WS, "mock-state.json");
  resetMock(STATE);
  const s = new Sup(STATE, WS);
  try {
    await s.start();
    await s.rpc("agent.create", { slug: "assistant", name: "Assistant" });
    await s.rpc("channel.create", { name: "test", agent: "assistant", token: TOKEN }); // auto-demarre

    // Idempotence : re-demarrer le MEME canal ne jette pas, rend le poller existant.
    let idem = null;
    try {
      idem = await s.rpc("channel.start", { connector: "test" });
    } catch (e) {
      idem = { error: e.message };
    }
    check(idem?.started === true && !idem.error, `B4: channel.start sur un canal deja demarre est idempotent (pas d'erreur) (${JSON.stringify(idem)})`);
    const liste = await listeCanaux(s);
    check(liste.filter((c) => c.slug === "tg:test").length === 1, "B4: un seul canal tg:test (pas de doublon)");

    // Verrou de TOKEN preserve : un 2e canal sur le MEME jeton refuse le poller.
    // La creation reussit (config sur disque) mais l'autostart echoue sur le
    // verrou (started:false) ; un channel.start explicite rejette 1=1.
    const clone = await s.rpc("channel.create", { name: "clone", agent: "assistant", token: TOKEN });
    check(clone?.started === false, `B4: create d'un clone sur le meme jeton reussit mais NE demarre pas (verrou) (${JSON.stringify(clone)})`);
    let rejette = false;
    let raison = "";
    try {
      await s.rpc("channel.start", { connector: "clone" });
    } catch (e) {
      rejette = true;
      raison = e.message;
    }
    check(rejette && /1 token = 1 poller/.test(raison), `B4: channel.start du clone rejette (anti-409, 1 token = 1 poller) (${raison})`);
  } finally {
    await s.stop();
    fs.rmSync(WS, { recursive: true, force: true });
  }
}

console.log(
  echecs === 0
    ? "\nTOUJOURS ALLUME : B1-B4 = PASS (create+boot autostart, falsif a des dents, verrou token preserve)"
    : `\nTOUJOURS ALLUME : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
