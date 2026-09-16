// VECTEUR "GARDE MEMOIRE" (ordre 2026-09-16-1350, PR 3, decision Matteo du 16/09) - l'ecran.
//
// CE QUE CE VECTEUR PROTEGE. Un demarrage refuse faute de memoire se LIT sur la fiche :
// « Memoire insuffisante pour lancer X : N Mo libres, plancher P Mo », avec « Reessayer ».
// Mesure du 16/09 qui motive : sous plancher force, la page recevait l'erreur RPC et
// l'ecran restait « Vigie est en pause », sans un mot. Et un agent mis en file faute de
// memoire dit SA raison, pas celle du plafond d'agents.
//
// La memoire est conduite par un faux /proc/meminfo (ROSTER_TEST_MEMINFO) que le vecteur
// reecrit : meme lecture que la prod, aucune RAM reellement manquante. Doublure d'agent
// qui met 4 s a sortir (sidecar/test/sortie-lente-child.mjs) : la file est visible.
//
//   1. REFUS : 300 Mo -> Reprendre Vigie -> fiche « refus-memoire », titre, mesure, geste
//      Reessayer ; TEMOIN : la memoire revient (4096 Mo), Reessayer -> Vigie tourne.
//   2. FILE : 600 Mo, deux agents inactifs -> Reprendre Novice -> fiche « en-file » qui dit
//      la memoire (600 Mo, plancher 800 Mo) ; la memoire revient pendant la sortie lente de
//      l'agent endormi -> Novice tourne.
//
// FALSIFICATION : ROSTER_SABOTAGE=garde-memoire-refus-muet -> REFUS rougit (l'ecran reste en
// pause) ; ROSTER_SABOTAGE=garde-memoire-lance-sans-attendre -> FILE rougit (Novice demarre
// dans la foulee, aucune file a l'ecran).
//
// ZERO QUOTA : dev-bridge sur espace jetable + enfant doublure.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startPreview, launchPage, makeCheck, gotoWithRetry, settle } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ouvrirAgent } from "./portes.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/sortie-lente-child.mjs");
const OUT = "verify/captures/garde-memoire";
fs.mkdirSync(OUT, { recursive: true });
const SUFFIXE = process.env.ROSTER_SABOTAGE ? `.${process.env.ROSTER_SABOTAGE}` : "";
// Sous un levier, seul le scenario qu'il casse est photographie : la capture de l'autre
// serait identique a l'honnete et ne dirait rien (constat du 16/09, deux fichiers inutiles).
const photographier = (levierVise) => !process.env.ROSTER_SABOTAGE || process.env.ROSTER_SABOTAGE === levierVise;

const WS = path.join(os.tmpdir(), "berlioz-garde-memoire-ui");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });
const MEMINFO = path.join(WS, "meminfo-factice");
const poserMemoire = (mo) => fs.writeFileSync(MEMINFO, `MemTotal:        6069000 kB\nMemAvailable:    ${mo * 1024} kB\n`);
poserMemoire(4096);

const pont = await demarrerPontDeTest({
  workspace: WS,
  sabotage: process.env.ROSTER_SABOTAGE || null,
  env: {
    ROSTER_CHILD_PATH: ENFANT,
    ROSTER_TEST_SORTIE_LENTE_MS: "4000",
    ROSTER_TEST_MEMINFO: MEMINFO,
    ROSTER_IDLE_SUSPEND_MS: "0",
    ROSTER_IDLE_SCAN_MS: "3600000",
  },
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
const attendreStatut = async (slug, cible, ms = 8000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if ((await rpc("agent.status", { agent: slug })).status === cible) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
};

// Decor, entierement AVANT la page (le pont est mono-client).
await rpc("agent.create", { slug: "vigie", name: "Vigie", claude_md: "# Vigie\n" });
await rpc("agent.create", { slug: "ancien", name: "Ancien", claude_md: "# Ancien\n" });
await rpc("agent.create", { slug: "novice", name: "Novice", claude_md: "# Novice\n" });
await rpc("agent.start", { agent: "ancien" });
check(await attendreStatut("ancien", "idle"), "DECOR : Ancien tourne (idle)");

const srv = await startPreview({ command: pont.viteCommand() });
const s = await launchPage({ device: "desktop", reducedMotion: "reduce" });
const erreursConsole = [];
s.page.on("console", (m) => m.type() === "error" && erreursConsole.push(m.text()));
s.page.on("pageerror", (e) => erreursConsole.push(String(e)));

const ecran = (slug) =>
  s.page.evaluate((x) => {
    const e = document.querySelector(`[data-fiche="${x}"] [data-ecran-etat]`);
    if (!e) return null;
    const b = e.querySelector("button[data-action]");
    return {
      etat: e.getAttribute("data-ecran-etat"),
      texte: e.textContent.replace(/\s+/g, " "),
      geste: b?.getAttribute("data-action") ?? null,
      libelle: b?.textContent.trim() ?? null,
    };
  }, slug);
const attendreEcran = (slug, etat, ms = 10_000) =>
  s.page
    .waitForFunction(
      ([x, e]) => document.querySelector(`[data-fiche="${x}"] [data-ecran-etat]`)?.getAttribute("data-ecran-etat") === e,
      [slug, etat],
      { timeout: ms },
    )
    .then(() => true)
    .catch(() => false);
// Un agent qui tourne n'a plus d'ecran d'etat : sa fiche offre « Mettre en pause ».
const attendreVivant = (slug, ms = 12_000) =>
  s.page
    .waitForFunction((x) => document.querySelector(`[data-fiche="${x}"] [data-action="endormir"]`) !== null, slug, { timeout: ms })
    .then(() => true)
    .catch(() => false);
const photo = async (slug, nom) => {
  await settle(s.page, { extraMs: 300 });
  const clip = await s.page.$eval(`[data-fiche="${slug}"]`, (e) => {
    const r = e.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  }).catch(() => null);
  await s.page.screenshot({ path: path.join(OUT, `${nom}${SUFFIXE}.png`), ...(clip ? { clip } : {}) });
};

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);

  // ---- 1. REFUS ----
  await ouvrirAgent(s.page, "Vigie");
  check(await attendreEcran("vigie", "pause"), "REFUS DEPART : Vigie jamais lancee est en pause");
  poserMemoire(300);
  await s.page.click('[data-fiche="vigie"] [data-ecran-etat] [data-action="reprendre"]');
  const refus = await attendreEcran("vigie", "refus-memoire");
  check(refus, "REFUS : apres Reprendre a 300 Mo, la fiche dit le refus memoire (et non « en pause »)");
  const e1 = await ecran("vigie");
  check(
    /Vigie n'a pas pu démarrer/.test(e1?.texte ?? "") && /Mémoire insuffisante pour lancer Vigie : /.test(e1?.texte ?? ""),
    `REFUS : le titre et la phrase le disent ("${e1?.texte?.slice(0, 70)}")`,
  );
  check(/300 Mo libres, plancher 800 Mo/.test(e1?.texte ?? ""), `REFUS : la mesure est ecrite ("${e1?.texte?.match(/\d+ Mo libres[^.]*/)?.[0]}")`);
  check(e1?.geste === "reessayer" && e1?.libelle === "Réessayer Vigie", `REFUS : le geste est Reessayer ("${e1?.libelle}")`);
  if (photographier("garde-memoire-refus-muet")) await photo("vigie", "fiche-refus-memoire");
  if (refus) {
    poserMemoire(4096);
    await s.page.click('[data-fiche="vigie"] [data-ecran-etat] [data-action="reessayer"]');
    check(await attendreVivant("vigie"), "REFUS TEMOIN : la memoire revenue, Reessayer demarre Vigie");
  }

  // ---- 2. FILE ----
  await ouvrirAgent(s.page, "Novice");
  check(await attendreEcran("novice", "pause"), "FILE DEPART : Novice jamais lance est en pause");
  poserMemoire(600);
  await s.page.click('[data-fiche="novice"] [data-ecran-etat] [data-action="reprendre"]');
  const enFile = await attendreEcran("novice", "en-file", 3500);
  check(enFile, "FILE : a 600 Mo, Novice passe en file (un agent inactif est endormi pour lui)");
  const e2 = await ecran("novice");
  check(
    /Mémoire insuffisante pour lancer Novice : 600 Mo libres, plancher 800 Mo/.test(e2?.texte ?? "") && !/plafond/.test(e2?.texte ?? ""),
    `FILE : l'ecran dit la memoire, pas le plafond ("${e2?.texte?.slice(0, 90)}")`,
  );
  if (photographier("garde-memoire-lance-sans-attendre")) await photo("novice", "fiche-en-file-memoire");
  poserMemoire(4096); // rendue pendant la sortie lente de l'agent endormi
  check(await attendreVivant("novice", 15_000), "FILE : apres la sortie de l'endormi, Novice tourne");

  check(erreursConsole.length === 0, `0 erreur console (${erreursConsole.length} relevee(s))`);
  if (erreursConsole.length) console.error(erreursConsole);
} finally {
  await s.close();
  await srv.stop?.();
  pont.arreter();
}

done();
