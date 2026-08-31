// ROUTAGE DE LA REPONSE CONVERSATIONNELLE - vecteurs R1-R4.
//
// Defaut trouve par test e2e REEL le 21/07 : l'inbound marchait de bout en
// bout, mais la reponse de l'agent ne repartait jamais ("chat_id is empty").
// L'agent publie un channel-out avec reply_to mais sans chat_id - une donnee
// de ROUTAGE confiee a l'obeissance du modele.
//
// Le superviseur la resout desormais depuis le channel-in d'origine, relu
// dans l'inbox PERSISTE (donc resistant a un redemarrage).
//
// A SEC : aucune session SDK, aucun reseau. Usage : node test-routage-reponse.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-routage-"));
const TOKEN = "123456:TEST-TOKEN-FACTICE-ROUTAGE";
const MOCK = path.join(__dirname, "test/telegram-mock.mjs");
const STATE = path.join(WS, "mock-state.json");
const CHAT_A = 111;
const CHAT_B = 222;

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

async function boot() {
  const proc = spawn("node", [SUP], {
    stdio: ["pipe", "pipe", "inherit"],
    env: {
      ...process.env,
      ROSTER_WORKSPACE: WS,
      ROSTER_TG_TRANSPORT: MOCK,   // API MOCKEE : aucun appel reseau
      ROSTER_TG_MOCK_STATE: STATE,
      // Harnais deterministe : channel.poll pilote a la main, boucle reelle
      // coupee (couverte par test-channel-ecoute).
      ROSTER_CANAL_SANS_BOUCLE: "1",
    },
  });
  const send = makeWriter(proc.stdin);
  let id = 1;
  const pend = new Map();
  const events = [];
  const rpc = (method, params) =>
    new Promise((res, rej) => {
      const i = id++;
      pend.set(i, { res, rej });
      send({ id: i, method, params });
    });
  await new Promise((pret) =>
    readJsonLines(proc.stdout, (m) => {
      if (typeof m.id === "number") {
        const p = pend.get(m.id);
        pend.delete(m.id);
        if (p) (m.ok ? p.res(m.result) : p.rej(new Error(m.error.message)));
      } else {
        events.push(m);
        if (m.event === "supervisor.ready") pret();
      }
    })
  );
  return {
    rpc,
    events,
    stop: async () => {
      proc.stdin.end();
      proc.kill();
      await new Promise((r) => setTimeout(r, 400));
    },
  };
}

/** Depose un channel-in comme le ferait le connecteur, et rend son id. */
async function deposerMessage(s, chatId, texte) {
  const r = await s.rpc("bus.publish", {
    envelope: {
      from: "tg:e2e",
      to: "scribe",
      type: "channel-in",
      payload: {
        channel: "telegram",
        chat_id: chatId,
        conversation_id: String(chatId),
        message_id: 900 + chatId,
        user: { id: 42 },
        text: texte,
      },
    },
  });
  return r.id;
}

/**
 * Reponse de l'agent, dans sa FORME REELLE (capturee en e2e le 21/07) :
 *   {from, to:"tg:...", type:"info", reply_to:<id du channel-in>,
 *    payload:{text}}
 * Type "info" et NON "channel-out" : l'agent repond via l'outil bus_publish,
 * dont c'est le type par defaut - il ne produit jamais un "channel-out".
 * Un premier jet de ce vecteur fabriquait un "channel-out" a la main : il
 * passait au vert en testant une forme que le vrai agent ne produit pas.
 * Aucun payload de routage : ni chat_id, ni channel, ni action.
 */
const reponse = (replyTo, texte) => ({
  from: "scribe",
  to: "tg:e2e",
  type: "info",
  reply_to: replyTo,
  payload: { text: texte },
});

/** Forme structuree explicite : elle porte deja son chat_id, elle ne doit
 *  surtout pas etre alteree par la resolution. */
const reponseStructuree = (chatId, texte) => ({
  from: "scribe",
  to: "tg:e2e",
  type: "channel-out",
  payload: { channel: "telegram", action: "message", chat_id: chatId, text: texte },
});

const envoyes = () => {
  try {
    return JSON.parse(fs.readFileSync(STATE, "utf8")).sent ?? [];
  } catch {
    return [];
  }
};

// ---------- mise en place ----------
fs.writeFileSync(STATE, JSON.stringify({ updates: [], calls: [], sent: [], reactions: [] }, null, 2));
let s = await boot();
await s.rpc("agent.create", { slug: "scribe", name: "Scribe" });
await s.rpc("channel.create", { name: "e2e", agent: "scribe", token: TOKEN });
await s.rpc("channel.start", { connector: "e2e" });

// ---------- R1 : la reponse repart vers la BONNE conversation ----------
{
  const idA = await deposerMessage(s, CHAT_A, "bonjour depuis A");
  await s.rpc("bus.publish", { envelope: reponse(idA, "reponse pour A") });
  await new Promise((r) => setTimeout(r, 800));
  const envoi = envoyes().find((c) => String(c.text ?? "").includes("reponse pour A"));
  check(Boolean(envoi), "R1: la reponse est bien partie");
  check(
    envoi && String(envoi.chat_id) === String(CHAT_A),
    "R1: le chat_id est RESOLU depuis le channel-in d'origine"
  );
}

// ---------- R2 : deux conversations, aucun melange ----------
{
  const idB = await deposerMessage(s, CHAT_B, "bonjour depuis B");
  await s.rpc("bus.publish", { envelope: reponse(idB, "reponse pour B") });
  await new Promise((r) => setTimeout(r, 500));
  const envoi = envoyes().find((c) => String(c.text ?? "").includes("reponse pour B"));
  check(
    envoi && String(envoi.chat_id) === String(CHAT_B),
    "R2: la reponse a B part vers B"
  );
  const versB = envoyes().filter((c) => String(c.chat_id) === String(CHAT_B));
  check(
    !versB.some((c) => String(c.text ?? "").includes("reponse pour A")),
    "R2: la reponse de A n'a JAMAIS fuite vers B"
  );
}

// ---------- R3 : sans reply_to = ERREUR NOMMEE, jamais un envoi devine ----------
{
  const avant = envoyes().length;
  await s.rpc("bus.publish", {
    envelope: {
      from: "scribe",
      to: "tg:e2e",
      type: "channel-out",
      payload: { channel: "telegram", action: "message", text: "orpheline" },
    },
  });
  await new Promise((r) => setTimeout(r, 500));
  check(envoyes().length === avant, "R3: rien n'est envoye sans destination resolvable");
  const err = s.events.find(
    (e) => e.event === "channel.error" && e.params?.stage === "routage"
  );
  check(Boolean(err), "R3: l'echec est NOMME (channel.error stage=routage)");
  check(
    !envoyes().some((c) => String(c.text ?? "").includes("orpheline")),
    "R3: aucun repli sur la derniere conversation vue"
  );
}

// ---------- R5 : un message portant DEJA son chat_id passe intact ----------
{
  await s.rpc("bus.publish", { envelope: reponseStructuree(CHAT_B, "structuree vers B") });
  await new Promise((r) => setTimeout(r, 500));
  const envoi = envoyes().find((c) => String(c.text ?? "").includes("structuree vers B"));
  check(
    envoi && String(envoi.chat_id) === String(CHAT_B),
    "R5: un cas structure (chat_id deja porte) part inchange"
  );
}

// ---------- R6 : le push d'approbation garde SON erreur precise ----------
{
  // Sans chat appaire, ownerChatId() vaut null : le payload n'a pas de
  // chat_id. La resolution ne doit PAS intercepter ce cas, sinon elle
  // remplace "aucun chat apparie" (precis, actionnable) par un vague
  // "destination inconnue" qui envoie chercher un bug de routage inexistant.
  const avant = s.events.length;
  await s.rpc("bus.publish", {
    envelope: {
      from: "scribe",
      to: "tg:e2e",
      type: "channel-out",
      payload: { channel: "telegram", action: "approval-request", approval_id: "inexistant" },
    },
  });
  await new Promise((r) => setTimeout(r, 500));
  const nouveaux = s.events.slice(avant).filter((e) => e.event === "channel.error");
  check(
    !nouveaux.some((e) => e.params?.stage === "routage"),
    "R6: le push d'approbation n'est pas intercepte par la resolution"
  );
  check(
    nouveaux.some((e) => e.params?.stage === "push-approval"),
    "R6: c'est la couche qui SAIT qui explique (stage=push-approval)"
  );
}

// ---------- R4 : la resolution SURVIT a un redemarrage ----------
{
  const idTardif = await deposerMessage(s, CHAT_A, "message avant restart");
  await s.stop();
  s = await boot(); // le superviseur repart : toute table memoire est perdue
  await s.rpc("channel.start", { connector: "e2e" }); // le canal reprend
  await s.rpc("bus.publish", { envelope: reponse(idTardif, "reponse apres restart") });
  await new Promise((r) => setTimeout(r, 600));
  const envoi = envoyes().find((c) =>
    String(c.text ?? "").includes("reponse apres restart")
  );
  check(Boolean(envoi), "R4: la reponse post-restart part quand meme");
  check(
    envoi && String(envoi.chat_id) === String(CHAT_A),
    "R4: le chat_id est relu depuis le bus PERSISTE, pas d'un cache memoire"
  );
}

// ---------- R7 : un post PROACTIF autorise (agent -> SON canal, reply_to null) va a l'OWNER ----------
// Forme REELLE de l'agent : type:info, reply_to:null, aucun payload de routage
// (le meme `reponse()` que R1-R2, avec reply_to null). C'est le fix de la
// livraison proactive : sans reply_to on ne devine pas une conversation, on va
// au chat appaire UNIQUE (ownerChatId) - pas "la derniere vue". Levier :
// routage-proactif-sans-owner.
{
  await s.rpc("channel.pairing.approve", { connector: "e2e", chat_id: CHAT_A });
  await s.rpc("bus.publish", { envelope: reponse(null, "resultat proactif de scribe") });
  await new Promise((r) => setTimeout(r, 700));
  const envoi = envoyes().find((c) => String(c.text ?? "").includes("resultat proactif de scribe"));
  check(Boolean(envoi), "R7: un post proactif AUTORISE (reply_to null) EST livre");
  check(
    envoi && String(envoi.chat_id) === String(CHAT_A),
    "R7: il va au chat appaire (ownerChatId), la forme REELLE de l'agent (type:info)"
  );
}

// ---------- R8 : un post proactif d'un TIERS (pas l'agent du canal) reste refuse ----------
// Scope "autorise" : from === conn.agent (ou hub). Un agent qui n'est pas celui
// du canal ne peut pas pousser vers son owner - pas de spam.
{
  const avant = envoyes().length;
  await s.rpc("bus.publish", {
    envelope: { from: "autre", to: "tg:e2e", type: "info", reply_to: null, payload: { text: "intrus proactif" } },
  });
  await new Promise((r) => setTimeout(r, 500));
  check(envoyes().length === avant, "R8: un post proactif d'un agent TIERS n'est PAS livre a l'owner");
  check(
    !envoyes().some((c) => String(c.text ?? "").includes("intrus proactif")),
    "R8: aucun repli owner pour un canal qui n'est pas le sien (scope from===conn.agent)"
  );
}

await s.stop();
fs.rmSync(WS, { recursive: true, force: true });
console.log(
  echecs === 0
    ? "\nROUTAGE REPONSE : R1-R8 = PASS (a sec, API mockee)"
    : `\nROUTAGE REPONSE : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
