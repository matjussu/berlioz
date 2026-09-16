// VECTEUR "LANCEMENT D'AGENT IMPOSSIBLE" (ordre 2026-09-16-1350, PR 2) - l'ecran.
//
// CE QUE CE VECTEUR PROTEGE. Quand le node des agents est introuvable, le geste
// "Reprendre" de l'ecran d'etat ne tue plus le moteur : la fiche passe "en erreur"
// (sante "dead", statutAffiche d'etat-agent.mjs) avec son bouton "Relancer", et la
// page reste reliee au moteur. Avant la PR 2, l'evenement 'error' du fork n'avait
// pas d'ecouteur : le superviseur mourait, le pont le suivait, et l'ecran tombait
// sur "moteur injoignable" (mesure du 16/09 sous EAGAIN, sidecar/test-lancement-agent.mjs).
//
// La panne est REELLE : ROSTER_AGENT_EXEC_PATH pointe le fork des agents vers un
// chemin absent (ENOENT au lancement). Le moteur, lui, tourne normalement.
//
// TEMOINS dans le meme run : l'ecran de depart est bien "pause" avec "Reprendre"
// (sinon "erreur" pourrait etre un etat anterieur), et apres les deux gestes le
// pont repond encore a une requete WebSocket et son processus n'est pas sorti.
//
// FALSIFICATION : ROSTER_SABOTAGE=lancement-agent-sans-ecouteur-error, propage au
// pont, retire l'ecouteur : ERREUR et VIVANT rougissent (l'ecran montre
// "moteur injoignable").
//
// ZERO QUOTA : dev-bridge sur espace jetable + enfant doublure (jamais lance ici).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startPreview, launchPage, makeCheck, gotoWithRetry, settle } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ouvrirAgent } from "./portes.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/dodo-child.mjs");
const OUT = "verify/captures/lancement-agent";
fs.mkdirSync(OUT, { recursive: true });

const WS = path.join(os.tmpdir(), "berlioz-lancement-agent-ui");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

const pont = await demarrerPontDeTest({
  workspace: WS,
  sabotage: process.env.ROSTER_SABOTAGE || null,
  env: { ROSTER_CHILD_PATH: ENFANT, ROSTER_AGENT_EXEC_PATH: "/nonexistent/berlioz-lancement-agent-ui/node" },
});

async function rpc(method, params) {
  const ws = new WebSocket(`ws://localhost:${pont.port}`);
  await new Promise((r, j) => {
    ws.addEventListener("open", r);
    ws.addEventListener("error", () => j(new Error("dev-bridge injoignable")));
  });
  try {
    return await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 10_000);
      ws.addEventListener("message", (e) => {
        for (const ligne of String(e.data).split("\n").filter(Boolean)) {
          let m;
          try {
            m = JSON.parse(ligne);
          } catch {
            continue;
          }
          if (m.id === 1) {
            clearTimeout(t);
            m.ok ? resolve(m.result) : reject(new Error(m.error?.message ?? "echec"));
          }
        }
      });
      ws.send(JSON.stringify({ id: 1, method, params }));
    });
  } finally {
    ws.close();
  }
}

await rpc("agent.create", { slug: "vigie", name: "Vigie", claude_md: "# Vigie\n" });

const srv = await startPreview({ command: pont.viteCommand() });
const s = await launchPage({ device: "desktop", reducedMotion: "reduce" });
const erreursConsole = [];
s.page.on("console", (m) => m.type() === "error" && erreursConsole.push(m.text()));
s.page.on("pageerror", (e) => erreursConsole.push(String(e)));

const ecran = () =>
  s.page.evaluate(() => {
    const e = document.querySelector("[data-ecran-etat]");
    if (!e) return null;
    const b = e.querySelector("button[data-action]");
    return {
      etat: e.getAttribute("data-ecran-etat"),
      texte: e.textContent.replace(/\s+/g, " "),
      heure: e.querySelector("[data-heure-etat]")?.textContent.trim() ?? null,
      geste: b?.getAttribute("data-action") ?? null,
      libelle: b?.textContent.trim() ?? null,
    };
  });
const attendreEcran = (etat, ms = 12_000) =>
  s.page
    .waitForFunction((x) => document.querySelector("[data-ecran-etat]")?.getAttribute("data-ecran-etat") === x, etat, { timeout: ms })
    .then(() => true)
    .catch(() => false);
// Les tentatives de lancement, comptees dans le journal du pont de test (PR 1) :
// une par geste. C'est ce qui rend RELANCE discriminant, l'ecran etant deja "erreur".
const tentatives = () => {
  try {
    return fs
      .readdirSync(path.join(WS, "logs"))
      .map((f) => fs.readFileSync(path.join(WS, "logs", f), "utf8"))
      .join("")
      .split("\n")
      .filter((l) => l.includes('"event":"agent.log"') && l.includes("lancement impossible : ENOENT")).length;
  } catch {
    return 0;
  }
};
const injoignable = () => s.page.evaluate(() => document.querySelector('[data-surface="moteur-injoignable"]') !== null);

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  await ouvrirAgent(s.page, "Vigie");

  // TEMOIN DE DEPART : jamais lance -> pause, geste "Reprendre".
  check(await attendreEcran("pause"), "DEPART : l'agent jamais lance est en pause");
  const depart = await ecran();
  check(depart?.geste === "reprendre", `DEPART : le geste offert est Reprendre ("${depart?.libelle}")`);

  // GESTE 1 : Reprendre -> le fork echoue (ENOENT).
  await s.page.click('[data-ecran-etat] [data-action="reprendre"]');
  const enErreur = await attendreEcran("erreur");
  check(enErreur, "ERREUR : apres Reprendre, la fiche dit l'agent en erreur (lancement impossible)");
  const e1 = await ecran();
  check(/Vigie est en erreur/.test(e1?.texte ?? ""), `ERREUR : le titre le dit ("${e1?.texte?.slice(0, 60)}")`);
  check(e1?.geste === "relancer" && e1?.libelle === "Relancer Vigie", `ERREUR : le geste offert est Relancer ("${e1?.libelle}")`);
  check(/^Erreur à\s*\d\d:\d\d$/.test(e1?.heure ?? ""), `ERREUR : l'heure de l'erreur est mesuree ("${e1?.heure}")`);
  check(!(await injoignable()), "VIVANT : la page n'affiche pas \"moteur injoignable\"");
  check(tentatives() === 1, `ERREUR : une tentative de lancement ecrite au journal (${tentatives()})`);
  await settle(s.page, { extraMs: 300 });
  // Un run sous levier ne doit pas ecraser la capture du run honnete : suffixe.
  const suffixe = process.env.ROSTER_SABOTAGE ? `.${process.env.ROSTER_SABOTAGE}` : "";
  await s.page.screenshot({ path: path.join(OUT, `fiche-en-erreur${suffixe}.png`) });

  // GESTE 2 : Relancer -> meme echec, toujours pas de mort du moteur.
  if (enErreur) {
    await s.page.click('[data-ecran-etat] [data-action="relancer"]');
    const t0 = Date.now();
    while (tentatives() < 2 && Date.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 500));
    const e2 = await ecran();
    check(tentatives() === 2, `RELANCE : le geste a bien relance un lancement (${tentatives()} tentatives au journal)`);
    check(e2?.etat === "erreur" && !(await injoignable()), `RELANCE : il echoue pareil et la page reste reliee (etat ${e2?.etat})`);
  }

  // Le moteur, mesure hors de la page. Mono-client : la requete prend la socket,
  // on ne redemande donc plus rien a la page apres.
  check(pont.bridge.exitCode === null && pont.bridge.signalCode === null, `VIVANT : le processus du pont n'est pas sorti (exit ${pont.bridge.exitCode})`);
  const statut = await rpc("agent.status", { agent: "vigie" }).catch((err) => ({ erreur: err.message }));
  check(statut?.status === "stopped", `VIVANT : le moteur repond encore et dit l'agent arrete (${JSON.stringify(statut).slice(0, 80)})`);

  check(erreursConsole.length === 0, `0 erreur console (${erreursConsole.length} relevee(s))`);
  if (erreursConsole.length) console.error(erreursConsole);
} finally {
  await s.close();
  await srv.stop?.();
  pont.arreter();
}

done();
