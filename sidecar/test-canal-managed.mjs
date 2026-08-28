// Vecteur MANAGED BOTS - creation d'un canal par un tap Telegram, sans coller
// de jeton a la main (Bot API 9.6).
//
// Lot C du chantier REGLAGES/CANAUX (28/08). Un bot "manager" (@BerliozAdminBot,
// Bot Management Mode) cree des bots ENFANTS sur confirmation de l'utilisateur.
// Flux PROUVE LIVE le 28/08 contre le vrai Telegram (100% HTTP Bot API, aucun
// MTProto) :
//   deep-link t.me/newbot/<manager>/<username>?name=... -> tap -> update
//   managed_bot { user, bot:{id,username} } (allowed_updates incl "managed_bot")
//   -> getManagedBotToken({ user_id: bot.id }) -> token enfant -> channel.create
//   + auto-start (lot B) + setMyName displayName (lot A).
//
// PARAM CONTRE-INTUITIF, prouve live : getManagedBotToken prend user_id = l'id
// du BOT ENFANT (pas l'id humain). La garantie reproductible en CI est le test
// mock ci-dessous (le script live exige un humain dans la boucle).
//
// Usage : node test-canal-managed.mjs

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { TelegramApi } from "./src/telegram/api.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const MOCK = path.join(__dirname, "test/telegram-mock.mjs");
const MANAGER_TOKEN = "111111:MANAGER-TOKEN-FACTICE";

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
const readMock = (state) => JSON.parse(fs.readFileSync(state, "utf8"));
// Un update managed_bot tel que le vrai Telegram le rend (structure prouvee live 28/08).
const managedUpdate = (updateId, botId, username) => ({
  update_id: updateId,
  managed_bot: {
    user: { id: 4242, is_bot: false, first_name: "Matteo" },
    bot: { id: botId, is_bot: true, first_name: "Berlioz Proof", username },
  },
});
const poserWorkspaceManager = (ws) => {
  fs.mkdirSync(path.join(ws, "manager"), { recursive: true });
  fs.writeFileSync(path.join(ws, "manager", "token"), MANAGER_TOKEN, { mode: 0o600 });
};
const listeCanaux = async (s) => (await s.rpc("channel.list", undefined)) ?? [];

// ============================================================
// C0 : api.mjs - getManagedBotToken / replaceManagedBotToken (unite)
// ============================================================
{
  const api = new TelegramApi("123:FACTICE", async (m, p) => ({ m, p }));
  if (typeof api.getManagedBotToken !== "function" || typeof api.replaceManagedBotToken !== "function") {
    check(false, "C0: getManagedBotToken / replaceManagedBotToken n'existent pas encore (feature manquante)");
  } else {
    const appels = [];
    const rec = new TelegramApi("123:FACTICE", async (m, p) => {
      appels.push({ m, p });
      return "888:CHILD-TOKEN";
    });
    await rec.getManagedBotToken({ userId: 8528507905 });
    check(
      appels[0]?.m === "getManagedBotToken" && appels[0]?.p?.user_id === 8528507905,
      `C0: getManagedBotToken envoie user_id = l'id du bot enfant (${JSON.stringify(appels[0]?.p ?? null)})`
    );
    appels.length = 0;
    await rec.replaceManagedBotToken({ userId: 8528507905 });
    check(
      appels[0]?.m === "replaceManagedBotToken" && appels[0]?.p?.user_id === 8528507905,
      "C0: replaceManagedBotToken envoie user_id = l'id du bot enfant"
    );
  }
}

// ============================================================
// C1 : verbe channel.createViaManaged -> intention + deep-link
// ============================================================
{
  const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-managed-c1-"));
  const STATE = path.join(WS, "mock-state.json");
  resetMock(STATE);
  poserWorkspaceManager(WS);
  const s = new Sup(STATE, WS);
  try {
    await s.start();
    await s.rpc("agent.create", { slug: "assistant", name: "Assistant" });
    const st = await s.rpc("manager.status", undefined).catch((e) => ({ error: e.message }));
    check(
      st?.configured === true && st?.username === "roster_test_bot",
      `C1: le poller manager est configure au boot et connait son username (${JSON.stringify(st)})`
    );
    const r = await s
      .rpc("channel.createViaManaged", { agent: "assistant", displayName: "Intendant" })
      .catch((e) => ({ error: e.message }));
    check(
      typeof r?.deep_link === "string" &&
        r.deep_link.startsWith("https://t.me/newbot/roster_test_bot/") &&
        /_bot(\?|$)/.test(r.deep_link),
      `C1: rend un deep-link t.me/newbot/<manager>/<username>_bot (${JSON.stringify(r)})`
    );
    check(
      r?.username?.startsWith("berlioz_assistant_") && r.username.endsWith("_bot"),
      `C1: username par defaut = berlioz_<agent>_<suffixe>_bot (${r?.username})`
    );
    const pending = JSON.parse(fs.readFileSync(path.join(WS, "manager", "pending.json"), "utf8"));
    check(
      pending[r.username]?.agent === "assistant" &&
        pending[r.username]?.displayName === "Intendant" &&
        Boolean(pending[r.username]?.slug),
      "C1: l'intention {username, slug, agent, displayName} est memorisee sur disque"
    );
  } finally {
    await s.stop();
    fs.rmSync(WS, { recursive: true, force: true });
  }
}

// ============================================================
// C2 : completion - un tap (update managed_bot) cree un canal VIVANT
// ============================================================
{
  const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-managed-c2-"));
  const STATE = path.join(WS, "mock-state.json");
  resetMock(STATE);
  poserWorkspaceManager(WS);
  const s = new Sup(STATE, WS);
  try {
    await s.start();
    await s.rpc("agent.create", { slug: "assistant", name: "Assistant" });
    const r = await s.rpc("channel.createViaManaged", { agent: "assistant", displayName: "Intendant" });
    // Matteo tape -> Telegram cree le bot -> le manager recoit l'update managed_bot.
    resetMock(STATE, { updates: [managedUpdate(1, 8528507905, r.username)] });
    const poll = await s.rpc("manager.poll", undefined).catch((e) => ({ error: e.message }));
    check(poll?.handled === 1, `C2: le poll manager traite 1 update managed_bot (${JSON.stringify(poll)})`);
    const liste = await listeCanaux(s);
    const canal = liste.find((c) => c.slug === `tg:${r.slug}`);
    check(Boolean(canal), `C2: un canal tg:${r.slug} est cree par le tap`);
    check(canal?.started === true, "C2: le canal cree par le tap est DEMARRE (auto-start lot B)");
    check(canal?.agent === "assistant", "C2: relie a l'agent de l'intention");
    const mock = readMock(STATE);
    check(
      (mock.managed_token_calls ?? []).includes(8528507905),
      "C2: getManagedBotToken appele avec user_id = l'id du bot enfant"
    );
    check(
      (mock.calls ?? []).some((c) => c.method === "setMyName" && c.params?.name === "Intendant"),
      "C2: setMyName(displayName) applique au nouveau canal (lot A)"
    );
    const pending = JSON.parse(fs.readFileSync(path.join(WS, "manager", "pending.json"), "utf8"));
    check(!pending[r.username], "C2: l'intention est consommee apres creation");
  } finally {
    await s.stop();
    fs.rmSync(WS, { recursive: true, force: true });
  }
}

// ============================================================
// C3 : pas de creation MUETTE - update sans intention correspondante
// ============================================================
{
  const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-managed-c3-"));
  const STATE = path.join(WS, "mock-state.json");
  resetMock(STATE, { updates: [managedUpdate(1, 777, "berlioz_inconnu_zzzz_bot")] });
  poserWorkspaceManager(WS);
  const s = new Sup(STATE, WS);
  try {
    await s.start();
    await s.rpc("manager.poll", undefined);
    const orphelin = s.events.find((e) => e.event === "manager.orphelin");
    check(Boolean(orphelin), "C3: un update sans intention correspondante est SIGNALE (manager.orphelin)");
    const liste = await listeCanaux(s);
    check(liste.length === 0, "C3: AUCUN canal cree (pas de creation muette)");
  } finally {
    await s.stop();
    fs.rmSync(WS, { recursive: true, force: true });
  }
}

// ============================================================
// C4 : FALSIFICATION (regle 9) - la garantie a des dents.
// Sous managed-bot-token-non-recupere, le poller recoit l'update et matche
// l'intention, mais NE recupere PAS le token -> aucun canal cree.
// ============================================================
{
  const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-managed-c4-"));
  const STATE = path.join(WS, "mock-state.json");
  resetMock(STATE);
  poserWorkspaceManager(WS);
  const s = new Sup(STATE, WS, { ROSTER_SABOTAGE: "managed-bot-token-non-recupere" });
  try {
    await s.start();
    await s.rpc("agent.create", { slug: "assistant", name: "Assistant" });
    const r = await s.rpc("channel.createViaManaged", { agent: "assistant", displayName: "Intendant" });
    resetMock(STATE, { updates: [managedUpdate(1, 8528507905, r.username)] });
    await s.rpc("manager.poll", undefined);
    const liste = await listeCanaux(s);
    check(
      !liste.find((c) => c.slug === `tg:${r.slug}`),
      "C4 (falsification): sous le levier, AUCUN canal cree malgre l'update matche"
    );
    const mock = readMock(STATE);
    check(
      !(mock.managed_token_calls ?? []).length,
      "C4 (falsification): getManagedBotToken n'est PAS appele (token non recupere)"
    );
  } finally {
    await s.stop();
    fs.rmSync(WS, { recursive: true, force: true });
  }
}

console.log(
  echecs === 0
    ? "\nMANAGED BOTS : C0-C4 = PASS (api + verbe + completion + no-muet + falsif a dents)"
    : `\nMANAGED BOTS : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
