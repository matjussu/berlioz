// Vecteur NOMMAGE - le nom d'AFFICHAGE d'un bot, editable a tout moment.
//
// Lot A du chantier REGLAGES/CANAUX (28/08). Trois identites se confondaient :
// le SLUG interne du canal (le champ "nom" de la creation, fige apres coup),
// le @username du bot (fige A VIE des la creation), et le nom d'AFFICHAGE (le
// first_name que les gens voient dans Telegram). Seul le dernier est editable,
// et AUCUN geste ne le modifiait - setMyName n'existait meme pas cote api.mjs
// (getMe / getUpdates / sendMessage seulement).
//
// Ce vecteur cable le verbe channel.setName et prouve que le nom change
// REELLEMENT : le verbe ne rend PAS le nom demande, il rend la MESURE getMe
// qui suit l'appel - la preuve appartient a l'API, pas a notre optimisme.
//
// Usage : node test-canal-nommage.mjs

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
const TOKEN = "123456:TEST-TOKEN-FACTICE-NOMMAGE";
const NOM_DEFAUT = "Roster Test Bot"; // le first_name par defaut rendu par le mock getMe

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

// Harnais superviseur (child + transport mocke), reduit de test-telegram.
class Sup {
  constructor(state, extraEnv = {}) {
    this.state = state;
    this.extraEnv = extraEnv;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
  }
  start(ws) {
    this.proc = spawn("node", [SUP], {
      stdio: ["pipe", "pipe", "inherit"],
      env: {
        ...process.env,
        ROSTER_WORKSPACE: ws,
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

const readMock = (state) => JSON.parse(fs.readFileSync(state, "utf8"));
const resetMock = (state, extra = {}) =>
  fs.writeFileSync(state, JSON.stringify({ updates: [], calls: [], sent: [], ...extra }, null, 2) + "\n");

// ============================================================
// N0 : api.mjs - setMyName envoie le bon appel (unite, zero reseau)
// ============================================================
{
  const api = new TelegramApi("123:FACTICE", async (method, params) => ({ method, params }));
  if (typeof api.setMyName !== "function") {
    check(false, "N0: TelegramApi.setMyName n'existe pas encore (feature manquante)");
  } else {
    const appels = [];
    const rec = new TelegramApi("123:FACTICE", async (method, params) => {
      appels.push({ method, params });
      return {};
    });
    await rec.setMyName({ name: "Intendant" });
    check(
      appels.length === 1 &&
        appels[0].method === "setMyName" &&
        appels[0].params.name === "Intendant",
      `N0: setMyName appelle la methode setMyName avec le nom (${JSON.stringify(appels[0]?.params ?? null)})`
    );
    check(
      !("language_code" in (appels[0]?.params ?? {})),
      "N0: sans langue, pas de language_code parasite dans les params"
    );
    appels.length = 0;
    await rec.setMyName({ name: "Intendant", languageCode: "fr" });
    check(
      appels[0]?.params?.language_code === "fr",
      "N0: avec langue, language_code est transmis"
    );
  }
}

// ============================================================
// N1 : verbe channel.setName - le nom change REELLEMENT (preuve getMe)
// ============================================================
{
  const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-nom-n1-"));
  const STATE = path.join(WS, "mock-state.json");
  resetMock(STATE);
  const s = new Sup(STATE);
  try {
    await s.start(WS);
    await s.rpc("agent.create", { slug: "assistant", name: "Assistant" });
    await s.rpc("channel.create", { name: "test", agent: "assistant", token: TOKEN });
    await s.rpc("channel.start", { connector: "test" });

    // Avant : le nom d'affichage mesure est le defaut.
    const avant = await s.rpc("channel.info", { connector: "test" }).catch((e) => ({ error: e.message }));
    check(
      avant?.first_name === NOM_DEFAUT,
      `N1: avant, le nom d'affichage mesure est le defaut (${JSON.stringify(avant)})`
    );

    // Le geste : renommer.
    let res;
    try {
      res = await s.rpc("channel.setName", { connector: "test", name: "Intendant Berlioz" });
    } catch (e) {
      res = { error: e.message };
    }
    check(
      res?.first_name === "Intendant Berlioz",
      `N1: channel.setName rend la MESURE getMe = le nouveau nom (${JSON.stringify(res)})`
    );

    // Preuve independante : une relecture getMe (channel.info) confirme.
    const apres = await s.rpc("channel.info", { connector: "test" }).catch((e) => ({ error: e.message }));
    check(
      apres?.first_name === "Intendant Berlioz",
      `N1: une relecture getMe confirme le changement (${JSON.stringify(apres)})`
    );

    // Et l'appel setMyName a REELLEMENT ete emis vers l'API.
    const calls = readMock(STATE).calls ?? [];
    check(
      calls.some((c) => c.method === "setMyName" && c.params?.name === "Intendant Berlioz"),
      "N1: setMyName a bien ete appele cote API (pas un cache local)"
    );
  } finally {
    await s.stop();
    fs.rmSync(WS, { recursive: true, force: true });
  }
}

// ============================================================
// N2 : FALSIFICATION (regle 9) - la garantie a des dents.
// Sous le levier nommage-sans-effet, l'appel setMyName reel est saute :
// le nom NE change PAS, mais le verbe rend quand meme. La mesure getMe rend
// l'ancien nom -> le temoin "le nom rendu == le nom demande" DOIT rougir.
// ============================================================
{
  const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-nom-n2-"));
  const STATE = path.join(WS, "mock-state.json");
  resetMock(STATE);
  const s = new Sup(STATE, { ROSTER_SABOTAGE: "nommage-sans-effet" });
  try {
    await s.start(WS);
    await s.rpc("agent.create", { slug: "assistant", name: "Assistant" });
    await s.rpc("channel.create", { name: "test", agent: "assistant", token: TOKEN });
    await s.rpc("channel.start", { connector: "test" });

    let res;
    try {
      res = await s.rpc("channel.setName", { connector: "test", name: "Nom Sabote" });
    } catch (e) {
      res = { error: e.message };
    }
    check(
      res?.first_name === NOM_DEFAUT,
      `N2 (falsification): sous le levier, le nom RENDU reste l'ancien - le temoin de N1 rougirait (${JSON.stringify(res)})`
    );
    const calls = readMock(STATE).calls ?? [];
    check(
      !calls.some((c) => c.method === "setMyName"),
      "N2 (falsification): sous le levier, AUCUN appel setMyName n'est emis (l'effet reel est bien saute)"
    );
  } finally {
    await s.stop();
    fs.rmSync(WS, { recursive: true, force: true });
  }
}

console.log(
  echecs === 0
    ? "\nNOMMAGE : N0-N2 = PASS (setMyName cable, prouve par getMe, falsif a des dents)"
    : `\nNOMMAGE : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
