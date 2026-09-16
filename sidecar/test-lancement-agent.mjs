// GARANTIE regle 9 - UN AGENT QUI NE PEUT PAS ETRE LANCE NE TUE PAS LE MOTEUR
// (ordre 2026-09-16-1350, PR 2).
//
// Propriete protegee : un fork d'agent qui echoue rend l'agent MORT avec son
// motif (agent.exit.motif, sante "dead", statut stopped) et le superviseur
// continue de repondre. Mesure qui motive, 16/09 : sous `prlimit --nproc=1:1`, un
// superviseur recoit EAGAIN au fork et meurt 26 ms apres agent.start, sans
// reponse ni evenement ; en prod, sa mort emporte le pont et tout le poste.
//
// Deux pannes REELLES, pas simulees dans le code :
//   E. ENOENT : le node des agents est introuvable (ROSTER_AGENT_EXEC_PATH pointe
//      vers un chemin absent). Deux lancements de suite : le second est le geste
//      "Relancer" de l'ecran d'erreur, il ne doit pas tuer non plus.
//   A. EAGAIN : la limite de processus du superviseur est abaissee a 1 par
//      `prlimit` une fois qu'il est pret (le fork echoue au noyau, comme sous
//      penurie). TEMOIN POSITIF dans le meme run : la limite rendue, le meme
//      agent demarre et passe idle. Sans lui, « l'agent est mort » pourrait etre
//      vrai d'un agent qui ne demarre jamais pour une autre raison.
//
// Superviseur seul (pas de pont), espace temporaire, doublure d'enfant sans
// session SDK (sidecar/test/dodo-child.mjs), demons partages vers un binaire absent.
//
// FALSIFICATION : ROSTER_SABOTAGE=lancement-agent-sans-ecouteur-error retire
// l'ecouteur ; E1 et A1 (superviseur vivant) rougissent, comme le 16/09.
//
// Usage : node sidecar/test-lancement-agent.mjs

import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const ENFANT = path.join(__dirname, "test/dodo-child.mjs");
const ABSENT = "/nonexistent/berlioz-test-lancement-agent";

let rouges = 0;
function verifier(nom, ok, detail = "") {
  console.log(`${ok ? "OK  " : "FAIL"} ${nom}${detail ? ` - ${detail}` : ""}`);
  if (!ok) rouges++;
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const espaces = [];

function lancerSuperviseur(envEnPlus = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-lancement-agent-"));
  espaces.push(ws);
  const proc = spawn(process.execPath, [SUP], {
    stdio: ["pipe", "pipe", "pipe"],
    env: {
      ...process.env,
      ROSTER_WORKSPACE: ws,
      ROSTER_CHILD_PATH: ENFANT,
      ROSTER_QMD_BIN: ABSENT,
      ROSTER_MCP_PROXY_BIN: ABSENT,
      ROSTER_MAX_AWAKE: "50",
      ...envEnPlus,
    },
  });
  const h = { ws, proc, events: [], pending: new Map(), nextId: 1, stderr: "", fin: null };
  proc.stderr.on("data", (d) => (h.stderr += d));
  proc.on("exit", (code, signal) => (h.fin = { code, signal }));
  const send = makeWriter(proc.stdin);
  proc.stdin.on("error", () => {}); // superviseur mort sous levier : l'ecriture suivante ne doit pas tuer le test
  readJsonLines(proc.stdout, (m) => {
    if (typeof m.id === "number") {
      h.pending.get(m.id)?.(m);
      h.pending.delete(m.id);
    } else h.events.push(m);
  });
  h.rpc = (method, params, ms = 5000) =>
    new Promise((resolve) => {
      const id = h.nextId++;
      h.pending.set(id, resolve);
      send({ id, method, params });
      setTimeout(() => {
        if (h.pending.delete(id)) resolve({ timeout: true });
      }, ms);
    });
  h.attendre = async (pred, ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const e = h.events.find(pred);
      if (e) return e;
      if (h.fin) return null;
      await pause(25);
    }
    return null;
  };
  h.vivant = () => {
    if (h.fin) return false;
    try {
      process.kill(proc.pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  h.arreter = async () => {
    if (h.fin) return;
    proc.stdin.end();
    const t0 = Date.now();
    while (!h.fin && Date.now() - t0 < 5000) await pause(50);
    if (!h.fin) proc.kill("SIGKILL");
  };
  return h;
}

// agent.status porte l'AgentStatus entier, donc `slug` ; les autres evenements `agent`.
const deLAgent = (e, slug) => (e.params?.agent ?? e.params?.slug) === slug;
/** Les evenements d'agent emis APRES l'indice `depuis`, pour ce slug. */
const apres = (h, depuis, slug) => h.events.slice(depuis).filter((e) => deLAgent(e, slug));

async function lancementEchoue(h, etiquette, slug, motifAttendu) {
  const depuis = h.events.length;
  const rep = await h.rpc("agent.start", { agent: slug });
  const exit = await h.attendre(
    (e) => e.event === "agent.exit" && e.params?.agent === slug && h.events.indexOf(e) >= depuis,
    5000
  );
  await pause(500); // laisse a une eventuelle mort differee le temps d'arriver
  verifier(`${etiquette}1 le superviseur survit au lancement rate`, h.vivant(), h.fin ? `sorti code ${h.fin.code} signal ${h.fin.signal}` : `pid ${h.proc.pid}`);
  const liste = h.vivant() ? await h.rpc("agent.list", {}) : { timeout: true };
  verifier(`${etiquette}1 et il repond encore (agent.list)`, liste.ok === true, JSON.stringify(liste).slice(0, 80));
  verifier(`${etiquette}2 la requete agent.start a eu sa reponse`, rep.timeout !== true, JSON.stringify(rep).slice(0, 100));
  verifier(
    `${etiquette}3 agent.exit porte le motif du lancement impossible`,
    motifAttendu.test(exit?.params?.motif ?? ""),
    `motif=${JSON.stringify(exit?.params?.motif)} code=${exit?.params?.code}`
  );
  const evts = apres(h, depuis, slug);
  const sante = evts.filter((e) => e.event === "agent.observed").map((e) => e.params.state?.health?.state).pop();
  verifier(`${etiquette}4 sante "dead" (l'ecran dit "en erreur", pas "en pause")`, sante === "dead", `sante=${sante}`);
  const statut = evts.filter((e) => e.event === "agent.status").map((e) => e.params.status).pop();
  verifier(`${etiquette}5 dernier agent.status : stopped`, statut === "stopped", `status=${statut}`);
  return { exit, depuis };
}

console.log(`ROSTER_SABOTAGE=${process.env.ROSTER_SABOTAGE ?? "(aucun)"}\n`);

// ---- E. ENOENT : node des agents introuvable ----
{
  console.log("E. node des agents introuvable (ENOENT)");
  const h = lancerSuperviseur({ ROSTER_AGENT_EXEC_PATH: `${ABSENT}/node` });
  const pret = await h.attendre((e) => e.event === "supervisor.ready", 15_000);
  verifier("E0 temoin : superviseur pret", !!pret);
  await h.rpc("agent.create", { slug: "sujet", name: "Sujet" });
  const premier = await lancementEchoue(h, "E", "sujet", /^lancement impossible : ENOENT : spawn .*ENOENT$/);
  // Un seul agent.exit par lancement : la fin de vie n'est pas traitee deux fois
  // quand l'envoi IPC du `start` echoue a son tour.
  const exits = apres(h, premier.depuis, "sujet").filter((e) => e.event === "agent.exit").length;
  verifier("E6 un seul agent.exit pour ce lancement", exits === 1, `${exits}`);
  // Mesure du 16/09 (premier run) : apres l'ENOENT, l'envoi IPC du `start` echoue
  // a son tour en EPIPE, second 'error' sur le meme enfant. Il doit etre ecrit
  // comme erreur secondaire, pas comme une seconde mort.
  const journaux = apres(h, premier.depuis, "sujet").filter((e) => e.event === "agent.log").map((e) => e.params.data);
  verifier(
    "E7 l'erreur secondaire (envoi IPC apres l'echec) est ecrite, sans seconde mort",
    journaux.some((d) => /^erreur du processus enfant : EPIPE/.test(d)),
    JSON.stringify(journaux)
  );
  if (h.vivant()) {
    console.log("   relance (geste Relancer de l'ecran d'erreur)");
    await lancementEchoue(h, "E'", "sujet", /^lancement impossible : ENOENT/);
  }
  if (rouges) console.log(`   stderr du superviseur (fin) :\n${h.stderr.split("\n").slice(-12).join("\n")}`);
  await h.arreter();
}

// ---- A. EAGAIN : limite de processus a 1, puis rendue ----
{
  console.log("\nA. fork refuse par le noyau (EAGAIN, prlimit --nproc)");
  const avant = rouges;
  const h = lancerSuperviseur();
  const pret = await h.attendre((e) => e.event === "supervisor.ready", 15_000);
  verifier("A0 temoin : superviseur pret", !!pret);
  await h.rpc("agent.create", { slug: "sujet", name: "Sujet" });
  const souple = execFileSync("prlimit", ["--pid", String(h.proc.pid), "--nproc", "--output=SOFT", "--noheadings"], { encoding: "utf8" }).trim();
  execFileSync("prlimit", ["--pid", String(h.proc.pid), "--nproc=1:"]);
  await lancementEchoue(h, "A", "sujet", /^lancement impossible : EAGAIN : spawn .*EAGAIN$/);
  if (h.vivant()) {
    execFileSync("prlimit", ["--pid", String(h.proc.pid), `--nproc=${souple}:`]);
    const depuis = h.events.length;
    const rep = await h.rpc("agent.start", { agent: "sujet" });
    const idle = await h.attendre(
      (e) => e.event === "agent.status" && deLAgent(e, "sujet") && e.params.status === "idle" && h.events.indexOf(e) >= depuis,
      8000
    );
    verifier(
      "A6 TEMOIN POSITIF : limite rendue, le meme agent demarre et passe idle",
      !!idle && typeof idle.params.pid === "number",
      `reponse=${JSON.stringify(rep).slice(0, 80)} pid=${idle?.params?.pid}`
    );
  } else {
    verifier("A6 TEMOIN POSITIF : limite rendue, le meme agent demarre et passe idle", false, "superviseur mort, relance impossible");
  }
  if (rouges > avant) console.log(`   stderr du superviseur (fin) :\n${h.stderr.split("\n").slice(-12).join("\n")}`);
  await h.arreter();
}

if (rouges === 0) for (const ws of espaces) fs.rmSync(ws, { recursive: true, force: true });
console.log(`\n${rouges === 0 ? "VERT" : `ROUGE : ${rouges} verification(s)`}`);
process.exit(rouges === 0 ? 0 : 1);
