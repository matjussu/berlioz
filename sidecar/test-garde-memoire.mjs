// GARANTIE regle 9 - LA GARDE MEMOIRE SE VOIT ET ATTEND LA MEMOIRE RENDUE
// (ordre 2026-09-16-1350, PR 3, decisions P2 et P3 du 16/09).
//
// Constat mesure qui motive, 16/09 : (1) un refus de la garde (libererRamSiNecessaire)
// ne partait qu'en exception - sur l'ecran, rien ; (2) quand la garde endormait un agent
// pour faire de la place, le nouvel agent etait forke a +10 ms et l'endormi sortait a
// +12 ms : la memoire etait comptee rendue avant de l'etre.
//
// Le superviseur lit un FAUX /proc/meminfo (ROSTER_TEST_MEMINFO) que le test reecrit :
// la garde est conduite sans manquer de RAM, par la meme lecture que la prod. Plancher
// par defaut (800 Mo). Doublure d'agent qui met 1,5 s a sortir (test/sortie-lente-child.mjs).
//
//   R  REFUS : 300 Mo, aucun idle -> agent.start-refuse {raison memoire, dispo 300,
//      plancher 800} AVANT la reponse RPC (en erreur), et aucun fork.
//      R' TEMOIN : 4096 Mo -> le meme agent demarre (pid).
//   V  REFUS SUR UN AUTRE CHEMIN que le RPC : un endormi recoit un message a 300 Mo ->
//      agent.start-refuse aussi (chemin reveil).
//   F  FILE : 600 Mo (deficit 200 -> un idle a endormir), l'ancien idle, on demande le
//      nouveau -> agent.suspendu ancien, agent.start-differe nouveau {raison memoire},
//      reponse RPC queued ; la memoire est rendue (4096 Mo ecrits) PENDANT la sortie
//      lente de l'ancien ; le nouveau n'est forke QU'APRES agent.exit de l'ancien, puis idle.
//   B  PAS DE BOUCLE : meme file mais la memoire reste a 600 Mo -> au drain, refus du
//      nouveau (agent.start-refuse), un seul agent endormi, pas de fork.
//
// FALSIFICATION :
//   ROSTER_SABOTAGE=garde-memoire-refus-muet          -> R1 et V1 rougissent ;
//   ROSTER_SABOTAGE=garde-memoire-lance-sans-attendre -> F2 et F3 rougissent (le nouveau
//     est forke dans la foulee, avant la sortie de l'ancien).
//
// Usage : node sidecar/test-garde-memoire.mjs

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const ENFANT = path.join(__dirname, "test/sortie-lente-child.mjs");

let rouges = 0;
function verifier(nom, ok, detail = "") {
  console.log(`${ok ? "OK  " : "FAIL"} ${nom}${detail ? ` - ${detail}` : ""}`);
  if (!ok) rouges++;
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const espaces = [];
const deLAgent = (e, slug) => (e.params?.agent ?? e.params?.slug) === slug;

function lancer() {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-garde-memoire-"));
  espaces.push(ws);
  const meminfo = path.join(ws, "meminfo-factice");
  const poserMemoire = (mo) => fs.writeFileSync(meminfo, `MemTotal:        6069000 kB\nMemAvailable:    ${mo * 1024} kB\n`);
  poserMemoire(4096);
  const proc = spawn(process.execPath, [SUP], {
    stdio: ["pipe", "pipe", "pipe"],
    env: {
      ...process.env,
      ROSTER_WORKSPACE: ws,
      ROSTER_CHILD_PATH: ENFANT,
      ROSTER_TEST_MEMINFO: meminfo,
      ROSTER_IDLE_SUSPEND_MS: "0", // tout idle est suspendable tout de suite
      ROSTER_IDLE_SCAN_MS: "3600000", // mais le dodo periodique ne passe pas pendant le test
      ROSTER_MAX_AWAKE: "50",
    },
  });
  const h = { ws, proc, poserMemoire, trace: [], pending: new Map(), nextId: 1, stderr: "" };
  proc.stderr.on("data", (d) => (h.stderr += d));
  const send = makeWriter(proc.stdin);
  proc.stdin.on("error", () => {});
  readJsonLines(proc.stdout, (m) => {
    if (typeof m.id === "number") {
      h.trace.push({ rep: m.id, ok: m.ok, m });
      h.pending.get(m.id)?.(m);
      h.pending.delete(m.id);
    } else h.trace.push({ evt: m.event, e: m });
  });
  h.rpc = (method, params, ms = 5000) =>
    new Promise((resolve) => {
      const id = h.nextId++;
      h.pending.set(id, resolve);
      send({ id, method, params });
      setTimeout(() => h.pending.delete(id) && resolve({ timeout: true, id }), ms);
    });
  h.evts = (depuis = 0) => h.trace.slice(depuis).filter((t) => t.evt).map((t) => t.e);
  h.attendre = async (pred, ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const i = h.trace.findIndex((t) => t.evt && pred(t.e));
      if (i >= 0) return i;
      await pause(25);
    }
    return -1;
  };
  h.arreter = async () => {
    proc.stdin.end();
    const t0 = Date.now();
    while (proc.exitCode === null && proc.signalCode === null && Date.now() - t0 < 8000) await pause(50);
    if (proc.exitCode === null && proc.signalCode === null) proc.kill("SIGKILL");
  };
  return h;
}

const demarre = (e, slug) => e.event === "agent.status" && deLAgent(e, slug) && typeof e.params.pid === "number";
const idle = (e, slug) => e.event === "agent.status" && deLAgent(e, slug) && e.params.status === "idle";

console.log(`ROSTER_SABOTAGE=${process.env.ROSTER_SABOTAGE ?? "(aucun)"}\n`);

// ---- R, R', V : refus sur le chemin RPC et sur le chemin reveil ----
{
  console.log("R. refus faute de memoire");
  const h = lancer();
  verifier("R0 temoin : superviseur pret", (await h.attendre((e) => e.event === "supervisor.ready", 15_000)) >= 0);
  await h.rpc("agent.create", { slug: "vigie", name: "Vigie" });
  h.poserMemoire(300);
  const depuis = h.trace.length;
  const rep = await h.rpc("agent.start", { agent: "vigie" });
  const iRep = h.trace.findIndex((t, i) => i >= depuis && t.rep === rep.id);
  const iRefus = h.trace.findIndex((t, i) => i >= depuis && t.evt === "agent.start-refuse" && deLAgent(t.e, "vigie"));
  const refus = iRefus >= 0 ? h.trace[iRefus].e.params : null;
  verifier(
    "R1 agent.start-refuse {raison memoire, dispo 300, plancher 800}, emis AVANT la reponse RPC",
    refus?.raison === "memoire" && refus?.dispo === 300 && refus?.plancher === 800 && iRefus < iRep,
    `refus=${JSON.stringify(refus)} indice refus=${iRefus} reponse=${iRep}`
  );
  verifier("R2 la reponse RPC est une erreur « memoire pleine »", rep.ok === false && /memoire pleine/.test(rep.error?.message ?? ""), JSON.stringify(rep).slice(0, 120));
  await pause(300);
  verifier("R3 aucun fork", !h.evts(depuis).some((e) => demarre(e, "vigie")));
  h.poserMemoire(4096);
  const d2 = h.trace.length;
  await h.rpc("agent.start", { agent: "vigie" });
  verifier("R' TEMOIN : 4096 Mo -> le meme agent demarre et passe idle", (await h.attendre((e) => h.trace.indexOf(h.trace.find((t) => t.e === e)) >= d2 && idle(e, "vigie"), 5000)) >= 0);

  console.log("\nV. refus sur le chemin reveil (message a un endormi)");
  await h.rpc("agent.create", { slug: "envoyeur", name: "Envoyeur" });
  const s = await h.rpc("agent.suspend", { agent: "vigie" });
  verifier("V0 temoin : vigie endormie", s.ok === true && (await h.attendre((e) => e.event === "agent.exit" && deLAgent(e, "vigie"), 5000)) >= 0, JSON.stringify(s).slice(0, 100));
  h.poserMemoire(300);
  const d3 = h.trace.length;
  await h.rpc("bus.publish", { envelope: { from: "envoyeur", to: "vigie", type: "info", payload: { text: "reveille-toi" } } });
  const iV = await h.attendre((e) => h.trace.findIndex((t) => t.e === e) >= d3 && e.event === "agent.start-refuse" && deLAgent(e, "vigie"), 4000);
  verifier("V1 le reveil refuse emet aussi agent.start-refuse", iV >= 0, h.evts(d3).map((e) => e.event).join(",").slice(0, 200));
  if (rouges) console.log(`   stderr (fin) :\n${h.stderr.split("\n").slice(-8).join("\n")}`);
  await h.arreter();
}

// ---- F : file, puis depart apres la sortie EFFECTIVE de l'endormi ----
async function scenarioFile(etiquette, { memoireRendue }) {
  const h = lancer();
  await h.attendre((e) => e.event === "supervisor.ready", 15_000);
  await h.rpc("agent.create", { slug: "ancien", name: "Ancien" });
  await h.rpc("agent.create", { slug: "nouveau", name: "Nouveau" });
  await h.rpc("agent.start", { agent: "ancien" });
  const pret = (await h.attendre((e) => idle(e, "ancien"), 5000)) >= 0;
  h.poserMemoire(600);
  const depuis = h.trace.length;
  const rep = await h.rpc("agent.start", { agent: "nouveau" });
  const differe = h.evts(depuis).find((e) => e.event === "agent.start-differe" && deLAgent(e, "nouveau"));
  const endormis = () => h.evts(depuis).filter((e) => e.event === "agent.suspendu").map((e) => e.params.agent);
  if (memoireRendue) h.poserMemoire(4096); // rendue PENDANT la sortie lente de l'ancien
  await h.attendre((e) => e.event === "agent.exit" && deLAgent(e, "ancien"), 6000);
  await pause(800);
  const t = h.trace.slice(depuis);
  const iExitAncien = t.findIndex((x) => x.evt === "agent.exit" && deLAgent(x.e, "ancien"));
  const iForkNouveau = t.findIndex((x) => x.evt && demarre(x.e, "nouveau"));
  return { h, pret, rep, differe, endormis: endormis(), iExitAncien, iForkNouveau, t, depuis };
}

{
  console.log("\nF. file faute de memoire, depart apres la sortie de l'endormi");
  const r = await scenarioFile("F", { memoireRendue: true });
  verifier("F0 temoin : l'ancien tournait (idle)", r.pret);
  verifier(
    "F1 l'ancien est endormi pour faire de la place, le nouveau passe en file {raison memoire, dispo 600, plancher 800}",
    r.endormis.join(",") === "ancien" && r.differe?.params?.raison === "memoire" && r.differe?.params?.dispo === 600 && r.differe?.params?.plancher === 800,
    `endormis=${r.endormis} differe=${JSON.stringify(r.differe?.params)}`
  );
  verifier("F2 la reponse RPC dit « en file », pas un demarrage", r.rep.ok === true && r.rep.result?.queued === true && r.rep.result?.raison === "memoire", JSON.stringify(r.rep).slice(0, 120));
  verifier(
    "F3 le nouveau n'est forke QU'APRES la sortie effective de l'ancien",
    r.iExitAncien >= 0 && r.iForkNouveau > r.iExitAncien,
    `indice exit ancien=${r.iExitAncien} fork nouveau=${r.iForkNouveau}`
  );
  verifier("F4 puis il passe idle", r.t.some((x) => x.evt && idle(x.e, "nouveau")));
  await r.h.arreter();
}

{
  console.log("\nB. la memoire reste basse : refus au drain, sans boucle");
  const r = await scenarioFile("B", { memoireRendue: false });
  const refus = r.t.filter((x) => x.evt === "agent.start-refuse" && deLAgent(x.e, "nouveau"));
  verifier("B0 temoin : l'ancien tournait et le nouveau etait en file", r.pret && r.differe?.params?.raison === "memoire");
  verifier("B1 au drain, le nouveau est refuse (agent.start-refuse)", refus.length === 1, `${refus.length} refus`);
  verifier("B2 un seul agent endormi, aucun fork du nouveau", r.endormis.length === 1 && r.iForkNouveau < 0, `endormis=${r.endormis} fork=${r.iForkNouveau}`);
  await r.h.arreter();
}

if (rouges === 0) for (const ws of espaces) fs.rmSync(ws, { recursive: true, force: true });
console.log(`\n${rouges === 0 ? "VERT" : `ROUGE : ${rouges} verification(s)`}`);
process.exit(rouges === 0 ? 0 : 1);
