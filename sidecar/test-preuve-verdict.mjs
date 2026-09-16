// PREUVE ET VERDICT SUR L'ORDRE NATIF - vecteurs du CONTRACT v0.5.
//
// La preuve attendue (sur `order`), la preuve livree (sur `order-done`) et le
// verdict de detclau (nouveau type `verdict`) deviennent des donnees natives du
// bus. Ce lot livre la DONNEE de bout en bout ; l'affichage est un 2e ordre.
//
// FALSIFICATION DIFFERENTIELLE, forme deja retenue dans ce depot (cf
// test-dependances.mjs) : chaque levier est joue dans un process a lui,
// l'observation honnete dans un autre, et on exige d'abord qu'elles DIFFERENT.
// Une assertion qui juge l'etat sabote dans l'absolu continue de passer le jour
// ou l'honnete vaut deja le mensonge. Un test vert sans son levier rouge ne
// prouve rien (regle 9).
//
// NEUF VECTEURS (spec section 4 + edge verdict-sans-cible et garantie isolee
// preuve-livree, reserves telead/detclau). Huit sont PURS (ordersFromBus /
// validateEnvelope / verifierProjectionOrdre, aucun bus, aucun disque) ;
// WHITELIST-ORDRE passe par
// le VRAI verbe de dispatch d'un superviseur reel, parce que dispatcherOrdre n'est
// pas exporte et que la forme reelle d'un ordre est celle que le producteur
// produit, pas celle qu'on croit qu'il produit.
//
// Usage : node test-preuve-verdict.mjs
//         node test-preuve-verdict.mjs --pure       (interne)
//         node test-preuve-verdict.mjs --dispatch    (interne)

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ordersFromBus } from "./src/projects/aggregate.mjs";
import { validateEnvelope } from "./src/bus.mjs";
import { verifierProjectionOrdre } from "./src/mobile/projection-ordre.mjs";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SUP = path.join(__dirname, "src/supervisor.mjs");

// ---------------------------------------------------------------------------
// Fixtures. Enveloppes brutes, ts EXPLICITES pour un tri deterministe (le
// verdict courant se derive de la chronologie).
// ---------------------------------------------------------------------------

const env = (o) => ({ reply_to: null, ...o });

// PROJECTION-TROIS : un ordre porte preuve_attendue, sa livraison porte
// preuve_livree, un verdict vert vise cette livraison.
const ENV_P3 = [
  env({ id: "o1", ts: "2026-09-16T10:00:00Z", from: "telead", to: "dev", type: "order",
    payload: { order_id: "O1", title: "Preuve et verdict", preuve_attendue: ["C1: VERDICT-TYPE vert + levier rouge"] } }),
  env({ id: "done-1", ts: "2026-09-16T11:00:00Z", from: "dev", to: "telead", type: "order-done",
    payload: { order_id: "O1", summary: "livre", preuve_livree: ["C1: VERDICT-TYPE vert, levier verdict-type-absent rouge"] } }),
  env({ id: "v1", ts: "2026-09-16T12:00:00Z", from: "detclau", to: "telead", type: "verdict", reply_to: "done-1",
    payload: { order_id: "O1", statut: "vert", preuves: ["round-trip mesure"], note: "ok" } }),
];

// VERDICT-ORPHELIN : un verdict qui reference un order_id jamais vu du bus.
const ENV_ORPH = [
  env({ id: "v-orph", ts: "2026-09-16T12:00:00Z", from: "detclau", to: "telead", type: "verdict", reply_to: "done-inconnu",
    payload: { order_id: "ORDRE-JAMAIS-VU", statut: "vert", preuves: ["x"] } }),
];

// VERDICT-PERIME : livraison A, verdict vert visant A, PUIS re-livraison B.
const ENV_PER = [
  env({ id: "o2", ts: "2026-09-16T10:00:00Z", from: "telead", to: "dev", type: "order",
    payload: { order_id: "O2", title: "Re-livraison" } }),
  env({ id: "done-A", ts: "2026-09-16T11:00:00Z", from: "dev", to: "telead", type: "order-done",
    payload: { order_id: "O2", summary: "livraison A" } }),
  env({ id: "v-A", ts: "2026-09-16T11:30:00Z", from: "detclau", to: "telead", type: "verdict", reply_to: "done-A",
    payload: { order_id: "O2", statut: "vert", preuves: ["juge la livraison A"] } }),
  env({ id: "done-B", ts: "2026-09-16T12:00:00Z", from: "dev", to: "telead", type: "order-done",
    payload: { order_id: "O2", summary: "re-livraison B" } }),
];

// VERDICT-SANS-CIBLE : un verdict SANS reply_to (detclau ne nomme pas sa cible).
// Il ne se rattache a AUCUNE livraison -> jamais courant, retenu marque perime,
// jamais un vert courant (edge exige par telead, regle 9). reply_to est omis :
// env() le met a null, donc cible = null.
const ENV_NOCIBLE = [
  env({ id: "o5", ts: "2026-09-16T10:00:00Z", from: "telead", to: "dev", type: "order",
    payload: { order_id: "O5", title: "Verdict sans cible" } }),
  env({ id: "done-5", ts: "2026-09-16T11:00:00Z", from: "dev", to: "telead", type: "order-done",
    payload: { order_id: "O5", summary: "livre" } }),
  env({ id: "v-sc", ts: "2026-09-16T12:00:00Z", from: "detclau", to: "telead", type: "verdict",
    payload: { order_id: "O5", statut: "vert", preuves: ["juge mais ne nomme pas la livraison"] } }),
];

// RETROCOMPAT : un ordre et sa livraison SANS les nouveaux champs.
const ENV_RC = [
  env({ id: "o3", ts: "2026-09-16T10:00:00Z", from: "telead", to: "dev", type: "order",
    payload: { order_id: "O3", title: "Sans nouveaux champs" } }),
  env({ id: "done-3", ts: "2026-09-16T11:00:00Z", from: "dev", to: "telead", type: "order-done",
    payload: { order_id: "O3", summary: "livre" } }),
];

// VERDICT-TYPE : une enveloppe verdict bien formee (7 cles d'enveloppe exactes).
const VERDICT_ENV = env({ id: "vt", ts: "2026-09-16T12:00:00Z", from: "detclau", to: "telead",
  type: "verdict", reply_to: "done-1", payload: { order_id: "O1", statut: "vert", preuves: ["x"] } });

// ---------------------------------------------------------------------------
// Observateur PUR : ce que les fonctions rendent, en JSON. Meme programme avec
// ou sans levier ; c'est le parent qui compare.
// ---------------------------------------------------------------------------

function pur() {
  const parId = (liste, oid) => liste.find((o) => o.order_id === oid) ?? null;
  const p3 = parId(ordersFromBus(ENV_P3, []), "O1");
  const rejets = [];
  ordersFromBus(ENV_ORPH, [], new Map(), rejets);
  const per = parId(ordersFromBus(ENV_PER, []), "O2");
  const nc = parId(ordersFromBus(ENV_NOCIBLE, []), "O5");
  const rc = parId(ordersFromBus(ENV_RC, []), "O3");
  const manques = verifierProjectionOrdre(Object.keys(p3 ?? {}));
  const vt = validateEnvelope(VERDICT_ENV);
  return {
    p3: { pa: p3?.preuve_attendue ?? null, pl: p3?.preuve_livree ?? null, verdict: p3?.verdict ?? null },
    orph: rejets.map((r) => ({ motif: r.motif, type: r.type })),
    per: { perime: per?.verdict?.perime ?? null, statut: per?.verdict?.statut ?? null, done_id: per?.done_id ?? null },
    noCible: { perime: nc?.verdict?.perime ?? null, statut: nc?.verdict?.statut ?? null },
    rc: { pa: rc?.preuve_attendue ?? null, pl: rc?.preuve_livree ?? null, verdict: rc?.verdict ?? null },
    manques,
    vt,
  };
}

if (process.argv.includes("--pure")) {
  process.stdout.write(JSON.stringify(pur()));
  process.exit(0);
}

// ---------------------------------------------------------------------------
// WHITELIST-ORDRE : le VRAI verbe de dispatch d'un superviseur reel, dans un
// workspace temporaire (jamais ~/AgentDesk). Aucun process de prod touche.
// ---------------------------------------------------------------------------

async function dispatch() {
  const WS = fs.mkdtempSync(path.join(os.tmpdir(), "preuve-verdict-"));
  const proc = spawn("node", [SUP], { stdio: ["pipe", "pipe", "ignore"], env: { ...process.env, ROSTER_WORKSPACE: WS } });
  const send = makeWriter(proc.stdin);
  let n = 1;
  const pend = new Map();
  readJsonLines(proc.stdout, (m) => {
    if (typeof m.id !== "number") return;
    const q = pend.get(m.id);
    if (!q) return;
    pend.delete(m.id);
    m.ok ? q.resolve(m.result) : q.reject(new Error(m.error.message));
  });
  const rpc = (method, params) =>
    new Promise((resolve, reject) => {
      const id = n++;
      pend.set(id, { resolve, reject });
      send({ id, method, params });
    });

  await new Promise((r) => setTimeout(r, 1500));
  await rpc("agent.create", { slug: "dev", name: "Dev" });
  const d = await rpc("order.dispatch", { to: "dev", title: "Preuve attendue", preuve_attendue: ["C1: WHITELIST-ORDRE vert"] });
  const liste = await rpc("order.list");

  proc.stdin.end();
  await new Promise((r) => proc.on("exit", r));
  fs.rmSync(WS, { recursive: true, force: true });

  const o = liste.find((x) => x.order_id === d.order_id) ?? null;
  return { pa: o?.preuve_attendue ?? null };
}

if (process.argv.includes("--dispatch")) {
  const r = await dispatch();
  process.stdout.write("\n@@D@@" + JSON.stringify(r) + "@@F@@\n");
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Parent : joue chaque observateur avec et sans levier, et compare.
// ---------------------------------------------------------------------------

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
  return ok;
};
const diff = (a, b) => JSON.stringify(a) !== JSON.stringify(b);

function purAvec(levier) {
  const r = spawnSync("node", [__filename, "--pure"], {
    encoding: "utf8",
    // Pose EXPLICITEMENT, vide compris : sans ce vidage, un levier deja present
    // dans l'environnement saboterait aussi le cote honnete, les deux seraient
    // identiques, et la comparaison ne mesurerait plus rien.
    env: { ...process.env, ROSTER_SABOTAGE: levier ?? "" },
  });
  if (r.status !== 0) throw new Error(`observateur pur (${levier ?? "honnete"}) : ${r.stderr}`);
  return JSON.parse(r.stdout);
}

function dispatchAvec(levier) {
  const r = spawnSync("node", [__filename, "--dispatch"], {
    encoding: "utf8",
    timeout: 90_000,
    env: { ...process.env, ROSTER_SABOTAGE: levier ?? "" },
  });
  const m = /@@D@@([\s\S]*?)@@F@@/.exec(r.stdout ?? "");
  if (!m) {
    console.error(r.stdout, r.stderr);
    throw new Error(`dispatch muet (${levier ?? "honnete"})`);
  }
  return JSON.parse(m[1]);
}

console.log("--- A. Les neuf vecteurs, cote honnete ---");
const h = purAvec(null);

check(
  h.p3.pa?.length === 1 && h.p3.pl?.length === 1 && h.p3.verdict?.statut === "vert" && h.p3.verdict?.perime === false,
  "PROJECTION-TROIS : preuve_attendue, preuve_livree ET verdict apparaissent sur l'ordre projete",
);
check(
  h.p3.pl?.length === 1,
  "PROJECTION-PREUVE-LIVREE : la preuve livree apparait sur l'ordre projete (garantie isolee, reserve R2)",
);
check(
  h.orph.some((r) => r.motif === "retour-orphelin" && r.type === "verdict"),
  "VERDICT-ORPHELIN : un verdict pour un ordre inconnu est compte en retour-orphelin, pas jete",
);
check(
  h.per.perime === true && h.per.statut === "vert",
  "VERDICT-PERIME : un verdict depasse par une re-livraison est marque perime (statut conserve)",
);
check(
  h.noCible.perime === true && h.noCible.statut === "vert",
  "VERDICT-SANS-CIBLE : un verdict sans reply_to n'est JAMAIS courant (perime, jamais un vert courant)",
);
check(
  Array.isArray(h.rc.pa) && h.rc.pa.length === 0 && Array.isArray(h.rc.pl) && h.rc.pl.length === 0 && h.rc.verdict === null,
  "RETROCOMPAT : un ordre/done SANS les champs -> defauts ([], [], null), comportement inchange",
);
check(
  h.manques.length === 0,
  `PARTITION-CLOSE : les 4 cles neuves sont declarees${h.manques.length ? "\n     " + h.manques.join("\n     ") : ""}`,
);
check(
  h.vt === null,
  "VERDICT-TYPE : une enveloppe verdict bien formee est ACCEPTEE (validateEnvelope, la porte du publish)",
);

const hd = dispatchAvec(null);
check(
  hd.pa?.length === 1,
  `WHITELIST-ORDRE : preuve_attendue passe le VRAI dispatch et arrive sur l'ordre publie (${JSON.stringify(hd.pa)})`,
);

console.log("\n--- B. Falsification : chaque garantie sait rougir ---");

let s;
s = purAvec("verdict-non-projete");
check(
  diff(s.p3.verdict, h.p3.verdict) && s.p3.verdict === null,
  "[verdict-non-projete] le verdict MANQUE sur l'ordre projete (PROJECTION-TROIS rouge)",
);

s = purAvec("preuve-livree-non-projetee");
check(
  diff(s.p3.pl, h.p3.pl) && (s.p3.pl?.length ?? 0) === 0,
  "[preuve-livree-non-projetee] la preuve livree MANQUE sur l'ordre projete (PROJECTION-PREUVE-LIVREE rouge)",
);

s = purAvec("verdict-hors-retour");
check(
  diff(s.orph, h.orph) && !s.orph.some((r) => r.type === "verdict"),
  "[verdict-hors-retour] le verdict orphelin DISPARAIT en silence (VERDICT-ORPHELIN rouge)",
);

s = purAvec("verdict-ignore-cible");
check(
  diff(s.per.perime, h.per.perime) && s.per.perime === false,
  "[verdict-ignore-cible] FAUX VERT : la re-livraison n'est plus marquee perime (VERDICT-PERIME rouge)",
);
check(
  diff(s.noCible.perime, h.noCible.perime) && s.noCible.perime === false,
  "[verdict-ignore-cible] FAUX VERT : le verdict sans cible devient courant (VERDICT-SANS-CIBLE rouge)",
);

s = purAvec("verdict-type-absent");
check(
  diff(s.vt, h.vt) && typeof s.vt === "string" && s.vt.includes("verdict"),
  "[verdict-type-absent] l'enveloppe verdict est REFUSEE au publish (VERDICT-TYPE rouge)",
);

s = purAvec("partition-oublie-verdict");
check(
  diff(s.manques, h.manques) && s.manques.some((m) => m.includes("verdict")),
  "[partition-oublie-verdict] la cloture NOMME la cle verdict non declaree (PARTITION-CLOSE rouge)",
);

const sd = dispatchAvec("dispatch-preuve-attendue-ignoree");
check(
  diff(sd.pa, hd.pa) && (sd.pa?.length ?? 0) === 0,
  "[dispatch-preuve-attendue-ignoree] preuve_attendue ABSENTE de l'ordre publie (WHITELIST-ORDRE rouge)",
);

console.log(
  echecs === 0
    ? "\nPREUVE-VERDICT : PASS (9 vecteurs verts, 7 leviers rouges)"
    : `\nPREUVE-VERDICT : ${echecs} echec(s)`,
);
process.exit(echecs === 0 ? 0 : 1);
