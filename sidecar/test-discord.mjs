// Connecteur Discord : vecteurs DC1-DC7. API MOCKEE, aucun appel reseau.
//
// Suite A SEC : ni session SDK, ni reseau. Toutes ces garanties portent sur
// le connecteur et le bus, pas sur le modele - elles sont donc auditables
// sans quota (technique generalisee depuis l'enfant espion).
// Usage : node test-discord.mjs

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Bus } from "./src/bus.mjs";
import { DiscordApi, MINIMAL_ACCESS, intentsBitfield } from "./src/discord/api.mjs";
import { DiscordConnector } from "./src/discord/connector.mjs";
import { UNROUTED } from "./src/channels/core.mjs";

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-discord-"));
const TOKEN = "TOKEN.FACTICE.DISCORD-ROSTER";
const SALON_VEILLE = "1001";
const SALON_MARKETING = "1002";
const SALON_INCONNU = "9999";
const OWNER = "u-matteo";
const AUTRE = "u-intrus";

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

// ---- API mockee : aucun octet vers discord.com ----
const calls = [];
const serverMessages = {}; // channelId -> [messages]
const mockTransport = async (route, params) => {
  calls.push({ route, params });
  if (route === "getMe") return { id: "bot1", username: "roster-bot", bot: true };
  if (route === "getMessages") {
    const chan = params.path.split("/")[2];
    const after = params.query.after;
    const all = serverMessages[chan] ?? [];
    const plusRecents = all.filter((m) => BigInt(m.id) > BigInt(after));
    // Discord renvoie du plus recent au plus ancien
    return plusRecents.slice(0, params.query.limit).reverse();
  }
  if (route === "createMessage") return { id: `msg-${calls.length}` };
  if (route === "editMessage") return { id: params.path.split("/").pop() };
  if (route === "interactionCallback") return null;
  if (route === "addReaction") return null;
  return {};
};

const makeSetup = (slug = "dc:equipe") => {
  const dir = path.join(WS, "connectors", slug.replace(":", "-"));
  const bus = new Bus(WS, () => {}, () => {});
  for (const agent of ["vera", "cm"]) {
    bus.register(agent, { kind: "agent", dir: path.join(WS, "agents", agent) });
  }
  bus.register(slug, { kind: "connector", dir });
  const api = new DiscordApi(TOKEN, mockTransport);
  const events = [];
  const conn = new DiscordConnector({
    dir,
    slug,
    api,
    bus,
    emit: (evt, params) => events.push({ evt, params }),
  });
  return { conn, bus, events, dir };
};

const message = (id, channelId, text, authorId = OWNER) => ({
  id: String(id),
  channel_id: channelId,
  content: text,
  timestamp: "2026-07-20T14:00:00.000Z",
  author: { id: authorId, username: "matteo", global_name: "Matteo", bot: false },
  attachments: [],
});

const inbox = (slug) => {
  const p = path.join(WS, "agents", slug, "bus", "inbox.jsonl");
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
};

// ---------- DC1 pairing : un salon inconnu ne declenche rien ----------
{
  const { conn } = makeSetup();
  const r = conn.handleMessage(message(1, SALON_VEILLE, "bonjour"));
  check(r.pending_pairing === true, "DC1: salon inconnu -> demande de pairing");
  check(inbox("vera").length === 0, "DC1: RIEN livre a un agent");
}

// ---------- DC2 routage par salon ----------
{
  const { conn, events } = makeSetup("dc:equipe2");
  conn.state.approvePairing(SALON_VEILLE, { userId: OWNER });
  conn.state.approvePairing(SALON_MARKETING, { userId: OWNER });
  conn.state.setRoute(SALON_VEILLE, "vera");
  conn.state.setRoute(SALON_MARKETING, "cm");

  const r1 = conn.handleMessage(message(10, SALON_VEILLE, "veille du jour"));
  const r2 = conn.handleMessage(message(11, SALON_MARKETING, "post a publier"));
  check(r1.agent === "vera", "DC2: #veille -> vera");
  check(r2.agent === "cm", "DC2: #marketing -> cm");
  check(r1.reason === "regle-de-conversation", "DC2: resolution par regle de salon");

  const boiteVera = inbox("vera").filter((e) => e.payload?.text === "veille du jour");
  check(boiteVera.length === 1, "DC2: vera a recu son message");
  check(
    boiteVera[0].payload.conversation_id === SALON_VEILLE,
    "DC2: conversation_id porte le salon (CONTRACT v0.3)"
  );
  // ETANCHEITE entre salons
  check(
    !inbox("cm").some((e) => e.payload?.text === "veille du jour"),
    "DC2: aucun melange entre salons"
  );
}

// ---------- DC3 etancheite : ni regle ni defaut = AUCUN agent ----------
{
  const { conn, events } = makeSetup("dc:equipe3");
  conn.state.approvePairing(SALON_INCONNU, { userId: OWNER });
  // un seul agent existe cote bus, et pourtant rien ne doit lui arriver
  const r = conn.handleMessage(message(20, SALON_INCONNU, "message orphelin"));
  check(r.unrouted === true, "DC3: message non route");
  // on cible CE message : les boites contiennent deja ceux des vecteurs
  // precedents (workspace partage), donc "boite vide" ne prouverait rien.
  const orphelinLivre = ["vera", "cm"].some((a) =>
    inbox(a).some((e) => e.payload?.text === "message orphelin")
  );
  check(!orphelinLivre, "DC3: AUCUN agent ne recoit le message orphelin");
  const evt = events.find((e) => e.evt === "channel.unrouted");
  check(Boolean(evt), "DC3: l'absence de route est VISIBLE (evenement emis)");
  check(Boolean(evt?.params.hint), "DC3: l'utilisateur sait quoi faire");
  check(conn.unroutedMessages().length === 1, "DC3: le message est conserve, pas perdu");

  // avec un defaut DECLARE, il passe - une declaration n'est pas une devinette
  conn.state.setDefaultAgent("vera");
  const r2 = conn.handleMessage(message(21, SALON_INCONNU, "avec defaut"));
  check(r2.agent === "vera" && r2.reason === "defaut-declare", "DC3: defaut declare applique");
}

// ---------- DC4 rattrapage REST apres invalidation de gateway ----------
{
  const { conn, events } = makeSetup("dc:equipe4");
  conn.state.approvePairing(SALON_VEILLE, { userId: OWNER });
  conn.state.setRoute(SALON_VEILLE, "vera");

  // un message vu normalement -> marqueur pose
  conn.handleMessage(message(100, SALON_VEILLE, "avant la coupure"));
  check(conn.lastSeen(SALON_VEILLE) === "100", "DC4: marqueur pose par salon");

  // pendant le trou, 3 messages arrivent cote serveur SANS passer par la gateway
  serverMessages[SALON_VEILLE] = [
    message(101, SALON_VEILLE, "pendant le trou 1"),
    message(102, SALON_VEILLE, "pendant le trou 2"),
    message(103, SALON_VEILLE, "pendant le trou 3"),
  ];
  const avant = inbox("vera").length;
  const res = await conn.recoverAfterInvalidSession();
  check(res.recovered === 3, `DC4: 3 messages rattrapes (obtenu ${res.recovered})`);
  const apres = inbox("vera").filter((e) => /pendant le trou/.test(e.payload?.text ?? ""));
  check(apres.length === 3, "DC4: les 3 sont livres a l'agent");
  check(
    apres.map((e) => e.payload.text).join("|") ===
      "pendant le trou 1|pendant le trou 2|pendant le trou 3",
    "DC4: ordre chronologique restitue (l'API renvoie l'inverse)"
  );
  check(conn.lastSeen(SALON_VEILLE) === "103", "DC4: marqueur avance apres rattrapage");

  // un second rattrapage ne duplique rien (id deterministe)
  const r2 = await conn.recoverAfterInvalidSession();
  check(r2.recovered === 0, "DC4: rattrapage idempotent, rien de duplique");

  const note = events.find((e) => e.evt === "channel.recovered");
  check(
    /non-message/.test(note?.params.note ?? ""),
    "DC4: la LIMITE de la garantie est dite (evenements non-message non rattrapes)"
  );
}

// ---------- DC5 id deterministe ----------
{
  const { conn } = makeSetup("dc:equipe5");
  conn.state.approvePairing(SALON_VEILLE, { userId: OWNER });
  conn.state.setRoute(SALON_VEILLE, "vera");
  conn.handleMessage(message(200, SALON_VEILLE, "unique"));
  const premier = inbox("vera").find((e) => e.payload?.message_id === "200");
  // rejeu du MEME message (cas d'un rattrapage qui recouvre)
  conn.handleMessage(message(200, SALON_VEILLE, "unique"));
  const tous = inbox("vera").filter((e) => e.payload?.message_id === "200");
  check(tous.every((e) => e.id === premier.id), "DC5: id DETERMINISTE au rejeu");
}

// ---------- DC6 approbation par bouton, LIRE != DECIDER ----------
{
  const { conn, events } = makeSetup("dc:equipe6");
  conn.state.approvePairing(SALON_VEILLE, { userId: OWNER });
  conn.state.setRoute(SALON_VEILLE, "vera");
  let decisions = [];
  conn.onDecision = async (d) => {
    decisions.push(d);
    return { ok: true };
  };
  await conn.pushApproval(
    { approval_id: "a-1", agent: "vera", title: "publier le post", command: "gh pr merge 1", risk: "high" },
    { shortId: "abc123", channelId: SALON_VEILLE }
  );
  const envoi = calls.filter((c) => c.route === "createMessage").pop();
  check(/publier le post/.test(envoi.params.body.content), "DC6: demande poussee dans le salon");
  check(/gh pr merge 1/.test(envoi.params.body.content), "DC6: COMMANDE EXACTE visible");
  check(envoi.params.body.components[0].components.length === 2, "DC6: 2 boutons");

  // un membre NON approbateur clique
  const r = await conn.handleInteraction({
    id: "i1",
    token: "t1",
    channel_id: SALON_VEILLE,
    member: { user: { id: AUTRE } },
    data: { custom_id: "ap:abc123" },
  });
  check(r.rejected === true, "DC6: le non-approbateur est refuse");
  check(decisions.length === 0, "DC6: AUCUNE decision enregistree");
  const inc = events.find((e) => e.evt === "security.unauthorized-decision");
  check(Boolean(inc), "DC6: incident trace");

  // le proprietaire clique
  const r2 = await conn.handleInteraction({
    id: "i2",
    token: "t2",
    channel_id: SALON_VEILLE,
    member: { user: { id: OWNER } },
    data: { custom_id: "ap:abc123" },
  });
  check(r2.decided === true, "DC6: le proprietaire decide");
  check(decisions[0]?.by === "discord", "DC6: source discord tracee");
  const edit = calls.filter((c) => c.route === "editMessage").pop();
  check(
    edit.params.body.components.length === 0,
    "DC6: boutons RETIRES apres decision (pas de bouton fantome)"
  );
}

// ---------- DC7 permissions et intents minimaux ----------
{
  const noms = MINIMAL_ACCESS.permissions.map((p) => p.name);
  check(noms.includes("READ_MESSAGE_HISTORY"), "DC7: READ_MESSAGE_HISTORY demandee");
  const why = MINIMAL_ACCESS.permissions.find((p) => p.name === "READ_MESSAGE_HISTORY").why;
  check(
    /silencieusement|vide/.test(why),
    "DC7: l'echec SILENCIEUX sans cette permission est explique"
  );
  check(
    MINIMAL_ACCESS.notRequested.includes("ADMINISTRATOR"),
    "DC7: ADMINISTRATOR explicitement NON demandee"
  );
  check(intentsBitfield() > 0, "DC7: bitfield d'intents calculable pour le guide");
  check(
    MINIMAL_ACCESS.intents.every((i) => i.why),
    "DC7: chaque intent est justifie (un bot trop permissif inquiete a juste titre)"
  );
}

// ---------- garde reseau ----------
{
  const routes = new Set(calls.map((c) => c.route));
  console.log(`[garde] routes API appelees : ${[...routes].join(", ")} - toutes mockees, 0 reseau`);
}

fs.rmSync(WS, { recursive: true, force: true });
console.log(
  failures === 0
    ? "\nCONNECTEUR DISCORD : DC1-DC7 = PASS (a sec, API mockee)"
    : `\nCONNECTEUR DISCORD : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
