// Vecteurs P1-P7 : relais Telegram des approbations (boutons inline).
// API MOCKEE uniquement, aucun appel reseau.
// Usage : node test-relay.mjs

import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";
import { shortId } from "./src/telegram/approval-relay.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const MOCK = path.join(__dirname, "test/telegram-mock.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-relay-"));
const STATE = path.join(WS, "mock-state.json");
const TOKEN = "123456:TEST-TOKEN-FACTICE-RELAIS";
const CHAT = 555; // groupe apparie
const OWNER = 777; // Matteo : approbateur
const INTRUS = 888; // autre membre du groupe : PAS approbateur

const mock = {
  read: () => JSON.parse(fs.readFileSync(STATE, "utf8")),
  write: (s) => fs.writeFileSync(STATE, JSON.stringify(s, null, 2) + "\n"),
  reset: (extra = {}) =>
    mock.write({
      updates: [],
      calls: [],
      sent: [],
      edits: [],
      answers: [],
      reactions: [],
      next_message_id: 2000,
      ...extra,
    }),
};
mock.reset();

class Sup {
  constructor() {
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
        ROSTER_WORKSPACE: WS,
        ROSTER_TG_TRANSPORT: MOCK,
        ROSTER_TG_MOCK_STATE: STATE,
        ROSTER_APPROVAL_SESSION_TIMEOUT_MS: "600000",
        // Harnais deterministe : channel.poll pilote a la main, boucle
        // reelle coupee (couverte par test-channel-ecoute).
        ROSTER_CANAL_SANS_BOUCLE: "1",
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
  wait(pred, ms = 60_000, label = "") {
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

const audit = () => {
  const p = path.join(WS, "services", "hub", "audit.jsonl");
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
};
const lastSent = () => {
  const s = mock.read().sent ?? [];
  return s[s.length - 1] ?? null;
};
const lastEdit = () => {
  const e = mock.read().edits ?? [];
  return e[e.length - 1] ?? null;
};
const lastAnswer = () => {
  const a = mock.read().answers ?? [];
  return a[a.length - 1] ?? null;
};

let updateId = 1;
const callbackUpdate = (data, userId = OWNER, messageId = null) => ({
  update_id: updateId++,
  callback_query: {
    id: `cb${updateId}`,
    from: { id: userId, username: userId === OWNER ? "matjussu" : "intrus" },
    message: { message_id: messageId ?? lastSent()?.message_id, chat: { id: CHAT } },
    data,
  },
});

// demande d'approbation posee directement dans le hub (pas besoin d'un
// vrai tour d'agent : on teste le RELAIS, pas le gate deja couvert par A1-A6)
async function seedApproval(s, { title, command, risk = "medium" }) {
  const before = new Set(Object.keys(hubQueue()));
  await s.rpc("approval.seed", { agent: "ops", tool: "Bash", target: command, title, risk });
  const added = Object.values(hubQueue()).find((e) => !before.has(e.approval_id));
  return added;
}
const hubQueue = () => {
  const p = path.join(WS, "services", "hub", "queue.json");
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : {};
};

const s = new Sup();
await s.start();
await s.rpc("agent.create", { slug: "ops", name: "Ops" });
// Agent SANS canal, cree explicitement : il sert au cas P8 "aucun relais
// n'est invente". L'espace neuf etant vide, plus rien n'est fourni d'office.
await s.rpc("agent.create", { slug: "main", name: "Main" });
await s.rpc("channel.create", { name: "matteo", agent: "ops", token: TOKEN });
await s.rpc("channel.start", { connector: "matteo" });
// appairage du GROUPE + declaration de l'approbateur (le proprietaire)
await s.rpc("channel.pairing.approve", {
  connector: "matteo",
  chat_id: CHAT,
  user_id: OWNER,
});

// ---------- P1 push + approbation par bouton ----------
{
  mock.reset({ next_message_id: 2000 });
  const entry = await seedApproval(s, {
    title: "deployer la preview",
    command: "npm run build && npm run deploy:preview",
    risk: "medium",
  });
  await s.wait(
    (m) => m.event === "channel.approval-pushed",
    20_000,
    "push P1"
  );
  const sent = lastSent();
  assert.match(sent.text, /Approbation demandee - ops/, "P1: titre");
  assert.match(
    sent.text,
    /npm run build && npm run deploy:preview/,
    "P1: COMMANDE EXACTE visible"
  );
  assert.match(sent.text, /Risque : moyen/, "P1: risque affiche");
  const kb = sent.reply_markup?.inline_keyboard;
  assert.ok(kb, "P1: clavier inline present");
  assert.deepEqual(
    kb.flat().map((b) => b.text),
    ["Approuver", "Refuser", "Toujours autoriser"],
    "P1: 3 boutons"
  );

  const sid = shortId(entry.approval_id);
  mock.read(); // sanity
  mock.write({ ...mock.read(), updates: [callbackUpdate(`ap:${sid}`)] });
  await s.rpc("channel.poll", { connector: "matteo" });
  await s.wait(
    (m) => m.event === "channel.approval-decided",
    20_000,
    "decision P1"
  );
  const q = hubQueue()[entry.approval_id];
  assert.equal(q.status, "approved", "P1: hub a enregistre l'approbation");
  assert.equal(q.decided_by, "telegram", "P1: source telegram");
  assert.ok(
    audit().some((e) => e.event === "decided" && e.by === "telegram"),
    "P1: audit trace la source"
  );
  assert.match(lastAnswer().text, /Approuve/, "P1: retour utilisateur au tap");
  console.log("P1 push + approbation par bouton: PASS");
}

// ---------- P4 edition du message apres decision ----------
{
  const edit = lastEdit();
  assert.ok(edit, "P4: message edite");
  assert.match(edit.text, /Approbation APPROUVE - ops/, "P4: etat final");
  assert.match(edit.text, /npm run build/, "P4: commande toujours visible");
  assert.deepEqual(
    edit.reply_markup.inline_keyboard,
    [],
    "P4: boutons RETIRES (pas de bouton fantome)"
  );
  console.log("P4 edition apres decision (boutons retires): PASS");
}

// ---------- P6 double tap idempotent ----------
{
  const entry = Object.values(hubQueue()).find((e) => e.status === "approved");
  const sid = shortId(entry.approval_id);
  const editsBefore = (mock.read().edits ?? []).length;
  mock.write({ ...mock.read(), updates: [callbackUpdate(`ap:${sid}`)] });
  await s.rpc("channel.poll", { connector: "matteo" });
  await new Promise((r) => setTimeout(r, 400));
  const decisions = audit().filter(
    (e) => e.event === "decided" && e.approval_id === entry.approval_id
  );
  assert.equal(decisions.length, 1, "P6: UNE seule decision enregistree");
  const ans = lastAnswer();
  assert.match(
    ans.text,
    /Deja approuvee/i,
    "P6: retour utilisateur PRECIS (pas un 'introuvable' trompeur)"
  );
  console.log(`P6 double tap: PASS (${decisions.length} decision, retour "${ans.text}")`);
}

// ---------- P2 refus ----------
{
  mock.reset({ next_message_id: 3000 });
  const entry = await seedApproval(s, {
    title: "supprimer le dossier temporaire",
    command: "rm -rf /tmp/build-cache",
    risk: "medium",
  });
  await s.wait(
    (m) => m.event === "channel.approval-pushed" && m.params.approval_id === entry.approval_id,
    20_000,
    "push P2"
  );
  const sid = shortId(entry.approval_id);
  mock.write({ ...mock.read(), updates: [callbackUpdate(`dn:${sid}`)] });
  await s.rpc("channel.poll", { connector: "matteo" });
  await s.wait(
    (m) =>
      m.event === "channel.approval-decided" &&
      m.params.approval_id === entry.approval_id,
    20_000,
    "refus P2"
  );
  assert.equal(hubQueue()[entry.approval_id].status, "denied", "P2: refuse");
  assert.match(lastEdit().text, /Approbation REFUSE/, "P2: message reflete le refus");
  console.log("P2 refus par bouton: PASS");
}

// ---------- P3 toujours autoriser -> regle creee ----------
{
  mock.reset({ next_message_id: 4000 });
  const entry = await seedApproval(s, {
    title: "redeploiement railway",
    command: "railway redeploy --service api",
    risk: "medium",
  });
  await s.wait(
    (m) => m.event === "channel.approval-pushed" && m.params.approval_id === entry.approval_id,
    20_000,
    "push P3"
  );
  const sid = shortId(entry.approval_id);
  mock.write({ ...mock.read(), updates: [callbackUpdate(`al:${sid}`)] });
  await s.rpc("channel.poll", { connector: "matteo" });
  await s.wait(
    (m) =>
      m.event === "channel.approval-decided" &&
      m.params.approval_id === entry.approval_id,
    20_000,
    "always P3"
  );
  const rules = await s.rpc("approval.rules", { agent: "ops" });
  assert.ok(rules.rules.length >= 1, "P3: regle creee");
  assert.match(
    rules.rules[rules.rules.length - 1].rule,
    /^Bash\(railway redeploy:\*\)$/,
    "P3: syntaxe permission rules"
  );
  console.log(`P3 toujours autoriser: PASS (regle ${rules.rules[rules.rules.length - 1].rule})`);
}

// ---------- Risque high : confirmation en 2 temps ----------
{
  mock.reset({ next_message_id: 5000 });
  const entry = await seedApproval(s, {
    title: "merge sur main",
    command: "gh pr merge 42 --merge",
    risk: "high",
  });
  await s.wait(
    (m) => m.event === "channel.approval-pushed" && m.params.approval_id === entry.approval_id,
    20_000,
    "push high"
  );
  const sid = shortId(entry.approval_id);
  // 1er tap : ne decide PAS, demande confirmation
  mock.write({ ...mock.read(), updates: [callbackUpdate(`ap:${sid}`)] });
  await s.rpc("channel.poll", { connector: "matteo" });
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(
    hubQueue()[entry.approval_id].status,
    "pending",
    "high: 1er tap ne decide pas"
  );
  const confirmMsg = lastEdit();
  assert.match(confirmMsg.text, /Confirmation requise - risque eleve/, "high: etape de confirmation");
  assert.match(confirmMsg.text, new RegExp(sid), "high: id visible");
  assert.match(confirmMsg.text, /gh pr merge 42/, "high: commande visible");

  // tap "confirmer" FORGE sans premiere etape sur une autre demande : refuse
  // (l'etat de confirmation vit cote connecteur, pas dans le callback_data)
  const other = await seedApproval(s, {
    title: "autre action sensible",
    command: "vercel --prod",
    risk: "high",
  });
  await s.wait(
    (m) => m.event === "channel.approval-pushed" && m.params.approval_id === other.approval_id,
    20_000,
    "push other"
  );
  const osid = shortId(other.approval_id);
  mock.write({ ...mock.read(), updates: [callbackUpdate(`ca:${osid}`)] });
  await s.rpc("channel.poll", { connector: "matteo" });
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(
    hubQueue()[other.approval_id].status,
    "pending",
    "high: callback_data de confirmation forge REFUSE"
  );
  assert.match(lastAnswer().text, /Confirmation invalide/, "high: retour explicite");

  // 2e tap legitime sur la premiere demande : decide
  mock.write({ ...mock.read(), updates: [callbackUpdate(`ca:${sid}`)] });
  await s.rpc("channel.poll", { connector: "matteo" });
  await s.wait(
    (m) =>
      m.event === "channel.approval-decided" &&
      m.params.approval_id === entry.approval_id,
    20_000,
    "confirm high"
  );
  assert.equal(hubQueue()[entry.approval_id].status, "approved", "high: 2e tap decide");
  console.log("Risque high (2 temps, id visible, confirmation forgee refusee): PASS");
}

// ---------- P5 chat non apparie ----------
{
  mock.reset({ next_message_id: 6000 });
  const entry = await seedApproval(s, {
    title: "action sensible",
    command: "echo P5",
    risk: "medium",
  });
  await s.wait(
    (m) => m.event === "channel.approval-pushed" && m.params.approval_id === entry.approval_id,
    20_000,
    "push P5"
  );
  const sid = shortId(entry.approval_id);
  const cq = callbackUpdate(`ap:${sid}`);
  cq.callback_query.message.chat.id = 424242; // chat INCONNU
  mock.write({ ...mock.read(), updates: [cq] });
  await s.rpc("channel.poll", { connector: "matteo" });
  const inc = await s.wait(
    (m) =>
      m.event === "security.unauthorized-decision" &&
      m.params.chat_id === 424242,
    20_000,
    "incident P5"
  );
  assert.match(inc.params.reason, /non appaire/, "P5: motif chat non apparie");
  assert.equal(
    hubQueue()[entry.approval_id].status,
    "pending",
    "P5: AUCUNE decision prise"
  );
  console.log("P5 callback d'un chat non appaire: PASS (rejete + trace)");
}

// ---------- P7 groupe apparie, membre NON approbateur ----------
{
  const entry = Object.values(hubQueue()).find(
    (e) => e.status === "pending" && e.command === "echo P5"
  );
  const sid = shortId(entry.approval_id);
  // chat legitime, mais utilisateur qui n'est PAS le proprietaire
  mock.write({ ...mock.read(), updates: [callbackUpdate(`ap:${sid}`, INTRUS)] });
  await s.rpc("channel.poll", { connector: "matteo" });
  const inc = await s.wait(
    (m) =>
      m.event === "security.unauthorized-decision" &&
      m.params.user_id === INTRUS,
    20_000,
    "incident P7"
  );
  assert.match(inc.params.reason, /non approbateur/, "P7: motif utilisateur non approbateur");
  assert.equal(inc.params.chat_id, CHAT, "P7: le chat etait bien appaire");
  assert.equal(
    hubQueue()[entry.approval_id].status,
    "pending",
    "P7: AUCUNE decision prise par le membre non autorise"
  );
  assert.match(
    lastAnswer().text,
    /pas autorise a approuver/,
    "P7: retour explicite a l'intrus"
  );
  // le proprietaire, lui, peut decider sur la MEME demande
  mock.write({ ...mock.read(), updates: [callbackUpdate(`ap:${sid}`, OWNER)] });
  await s.rpc("channel.poll", { connector: "matteo" });
  await s.wait(
    (m) =>
      m.event === "channel.approval-decided" &&
      m.params.approval_id === entry.approval_id,
    20_000,
    "decision owner P7"
  );
  assert.equal(hubQueue()[entry.approval_id].status, "approved", "P7: le proprietaire decide");
  console.log("P7 groupe appaire, membre non approbateur: PASS (refus + trace, proprietaire OK)");
}

// ---------- Fallback mot-cle ----------
{
  mock.reset({ next_message_id: 7000 });
  const entry = await seedApproval(s, {
    title: "action fallback",
    command: "echo FALLBACK",
    risk: "medium",
  });
  await s.wait(
    (m) => m.event === "channel.approval-pushed" && m.params.approval_id === entry.approval_id,
    20_000,
    "push fallback"
  );
  const sid = shortId(entry.approval_id);
  mock.write({
    ...mock.read(),
    updates: [
      {
        update_id: updateId++,
        message: {
          message_id: 9100,
          date: 1_770_000_000,
          chat: { id: CHAT, type: "group" },
          from: { id: OWNER, username: "matjussu" },
          text: `oui ${sid}`,
        },
      },
    ],
  });
  await s.rpc("channel.poll", { connector: "matteo" });
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(
    hubQueue()[entry.approval_id].status,
    "approved",
    "fallback: mot-cle avec id accepte"
  );
  console.log("Fallback mot-cle (id obligatoire): PASS");
}

// ---------- P8 : le relais est ENREGISTRE au moment du push ----------
{
  // Quelqu'un dont la session est suspendue veut savoir si la demande a
  // atteint son telephone. Cette information ne se reconstitue pas apres
  // coup : elle doit etre notee au moment du fait, succes comme echec.
  // (a) agent AVEC canal : le relais est enregistre, et enregistre comme reussi
  const avec = await s.rpc("approval.seed", {
    agent: "ops",
    tool: "Bash",
    target: "git push origin v0.4.2",
    title: "Demande a executer git push origin v0.4.2",
    risk: "high",
  });
  let enFile = await s.rpc("approval.list", { status: "pending" });
  const relais = enFile.find((e) => e.approval_id === avec.approval_id)?.relaye_vers;
  assert.ok(relais, "P8: le relais est enregistre sur l'entree");
  assert.equal(relais.canal, "telegram");
  assert.equal(relais.ok, true, "P8: un push reussi est enregistre comme reussi");
  assert.ok(relais.publie_le, "P8: l'instant du relais est date");
  assert.equal(typeof relais.ok, "boolean", "P8: l'echec est representable, pas seulement le succes");

  // (b) agent SANS canal : RIEN n'est enregistre. L'interface n'affichera
  // donc aucune mention de relais, au lieu d'en affirmer un qui n'a pas eu
  // lieu. C'est le troisieme etat, et c'est celui qu'on oublie d'habitude.
  const sans = await s.rpc("approval.seed", {
    agent: "main",
    tool: "Bash",
    target: "ls",
    title: "Demande sans canal",
    risk: "low",
  });
  enFile = await s.rpc("approval.list", { status: "pending" });
  const sansRelais = enFile.find((e) => e.approval_id === sans.approval_id);
  assert.ok(sansRelais, "P8: la demande sans canal est bien en file");
  assert.equal(
    sansRelais.relaye_vers ?? null,
    null,
    "P8: sans canal, AUCUN relais n'est invente"
  );
  console.log("P8 relais enregistre au moment du push (avec et sans canal) : PASS");
}

// ---------- garde reseau ----------
{
  const methods = new Set((mock.read().calls ?? []).map((c) => c.method));
  console.log(`[garde] appels API mockes : ${[...methods].join(", ")} (0 reseau)`);
}

await s.stop();
fs.rmSync(WS, { recursive: true, force: true });
console.log("\nRELAIS TELEGRAM APPROBATIONS : P1-P7 + high risk + fallback = PASS");
