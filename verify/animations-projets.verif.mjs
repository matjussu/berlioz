// VECTEUR DES ANIMATIONS DE LA SURFACE PROJETS (lot 4e) - reduced-motion ET
// fenetre cachee, mesures sur les VRAIS porteurs.
//
// CE QU'IL GARDE (conception §2, fluidite ; perimetre tranche par Jarvis le 15/09).
// 1. LES ANIMATIONS CONTINUES s'arretent quand la fenetre est cachee et sous
//    `prefers-reduced-motion`. Sur la surface projets il n'y en a qu'une sorte
//    (inventaire du 15/09) : `rk-pulse-slow` sur trois « chargement… »
//    (AssetCard, DocumentView, ApercuView).
// 2. LES ENTREES PONCTUELLES (`rk-rise` des cartes de la vitrine, `rk-fade` des
//    feuillets) sont coupees sous reduced-motion, CIBLEES sur la surface projets
//    comme le fil le fait pour les siennes. Pas de pause en fenetre cachee : une
//    entree de 0,3 s n'a rien a mettre en pause.
// 3. LE CIBLAGE NE GLISSE PAS EN GLOBAL : un `rk-fade` HORS de la surface
//    projets (le premier lancement) garde son animation sous reduced-motion.
//    Les utilitaires globaux relevent du lot 7.
//
// POURQUOI RETENIR LA SOCKET PLUTOT QU'INJECTER UN PORTEUR. « chargement… » est
// transitoire : il disparait des que le moteur repond. Un element fabrique
// portant `rk-pulse-slow` ne mesurerait que la doublure. Le vecteur sous-classe
// donc `WebSocket` dans la page (meme geste que flotte.verif.mjs) et NE
// TRANSMET PAS les demandes d'apercu, de lecture et d'octets : le vrai composant
// reste en chargement, avec sa vraie classe et ses vrais ancetres. Chaque
// retenue a son temoin (le verbe retenu est lu, et le « chargement… » est la).
//
// (c) « la pulsation repart » n'a de sens que si (b) est vert : sur un code sans
// veille, l'animation ne s'arrete jamais et (c) est vrai des deux cotes.
//
// FALSIFICATION :
//   ROSTER_SABOTAGE=projets-animations-sans-veille node verify/animations-projets.verif.mjs
//     -> les controles (b) ROUGISSENT, sur les trois porteurs
//   Le reduced-motion est du CSS pur, sans levier naturel : il se falsifie par
//   REJEU sur les fichiers de main (A/B), ou (b) et (d) doivent rougir.
//
// Le pont de dev est MONO-CLIENT : le decor est pose AVANT que la page ne se
// connecte, et les deux pages se succedent sans se chevaucher.
//
// Usage : node verify/animations-projets.verif.mjs

import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
} from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ongletHaut, ouvrirProjet } from "./portes.mjs";

const { check, done } = makeCheck();

// LE LEVIER D'INTERFACE NE DOIT PAS ATTEINDRE LE MOTEUR (mesure du 13/09 sur
// tiroir-fichiers) : lu, puis retire avant le demarrage du pont.
const UI_SABOTAGE = process.env.ROSTER_SABOTAGE ?? "";
delete process.env.ROSTER_SABOTAGE;
if (UI_SABOTAGE) console.log(`[SABOTAGE UI] roster:ui-sabotage=${UI_SABOTAGE}`);

const SLUG = "chantier-anim";
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-anim-ws-"));
const REPO = fs.mkdtempSync(path.join(os.homedir(), ".roster-verif-anim-"));
execSync(`git init -q && git -c user.email=t@t -c user.name=Test commit -q --allow-empty -m "socle"`, {
  cwd: REPO,
});
// DECOR : un .md (vue Document) et un .docx (apercu leger), et AUCUN agent -
// c'est ce qui affiche le premier lancement, porteur du controle de ciblage. Le
// contenu des fichiers ne compte pas : les demandes qui le liraient sont retenues.
fs.writeFileSync(path.join(REPO, "a-note.md"), "# Note\n\nune ligne.\n");
fs.writeFileSync(path.join(REPO, "b-cadrage.docx"), "docx");

const pont = await demarrerPontDeTest({
  workspace: WS,
  env: { ROSTER_CHILD_PATH: path.resolve("sidecar/test/berlioz-child.mjs") },
});
await pont.rpc("project.create", { slug: SLUG, name: "Chantier Anim", repos: [REPO] });
const srv = await startPreview({ command: pont.viteCommand() });

// Script d'init : la socket qui retient, et la visibilite pilotable.
const INSTRUMENTS = () => {
  window.__retenir = null; // null = rien ; sinon un tableau de verbes
  window.__retenus = [];
  const Origine = window.WebSocket;
  window.WebSocket = class extends Origine {
    send(data) {
      if (window.__retenir) {
        try {
          const m = JSON.parse(String(data));
          if (window.__retenir.includes(m.method)) {
            window.__retenus.push(m.method);
            return;
          }
        } catch {
          /* pas du JSON-RPC (client HMR de vite) : on transmet */
        }
      }
      return super.send(data);
    }
  };
  let v = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
  Object.defineProperty(document, "hidden", { configurable: true, get: () => v === "hidden" });
  window.__cacher = (c) => {
    v = c ? "hidden" : "visible";
    document.dispatchEvent(new Event("visibilitychange"));
  };
};
const VERBES_RETENUS = [
  "project.asset.preview",
  "project.asset.read",
  "project.asset.apercu",
  "project.asset.bytes",
];

const SEL_FEUILLET = '[data-surface="assets"] .rk-asset';
const SEL_PULSE_FEUILLET = '[data-surface="assets"] .rk-pulse-slow';
const SEL_PULSE_VUE = '[data-surface="projets"] p.rk-pulse-slow';
const SEL_CARTE = `[data-surface="accueil-projets"] [data-projet="${SLUG}"]`;
const SEL_HORS_PROJETS = '[data-surface="premier-lancement"] > .rk-fade';

async function ouvrirPage(mouvement) {
  const s = await launchPage({
    device: { width: 1440, height: 900 },
    reducedMotion: mouvement,
    init: INSTRUMENTS,
    initStorage: UI_SABOTAGE ? { "roster:ui-sabotage": UI_SABOTAGE } : null,
  });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  return s;
}

const attendre = (page, fn, arg, ms = 15_000) =>
  page
    .waitForFunction(fn, arg, { timeout: ms })
    .then(() => true)
    .catch(() => false);

/** L'animation d'un element, telle que le moteur de rendu l'applique. */
const lire = (page, sel) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return {
      nom: cs.animationName,
      etat: cs.animationPlayState,
      joue: el.getAnimations().map((a) => a.playState),
      dansProjets: Boolean(el.closest('[data-surface="projets"]')),
    };
  }, sel);

async function allerALaCarte(page) {
  await ongletHaut(page, "Projets");
  check(
    await attendre(page, (sel) => Boolean(document.querySelector(sel)), SEL_CARTE, 30_000),
    "D1: la carte du projet de decor est sur la vitrine",
  );
}

async function allerALaFiche(page) {
  await page.evaluate((v) => {
    window.__retenir = v;
  }, VERBES_RETENUS);
  await ouvrirProjet(page, SLUG);
  const enChargement = await attendre(
    page,
    (sel) => document.querySelectorAll(sel).length >= 2,
    SEL_PULSE_FEUILLET,
    30_000,
  );
  const retenus = await page.evaluate(() => window.__retenus.slice());
  check(
    enChargement && retenus.includes("project.asset.preview"),
    `D2: temoin de retenue - les deux feuillets restent en chargement (retenus : ${[...new Set(retenus)].join(", ") || "rien"})`,
  );
}

async function ouvrirVue(page, fichier, verbe) {
  await page.click(`[data-surface='assets'] button[data-testid='asset-apercu']:has-text('${fichier}')`);
  const enChargement = await attendre(page, (sel) => Boolean(document.querySelector(sel)), SEL_PULSE_VUE);
  const retenus = await page.evaluate(() => window.__retenus.slice());
  check(
    enChargement && retenus.includes(verbe),
    `D3: temoin de retenue - ${fichier} ouvert reste en chargement (${verbe} retenu : ${retenus.includes(verbe)})`,
  );
}

async function revenirALaFiche(page) {
  await page.click("[data-testid='retour']");
  await attendre(page, (sel) => document.querySelectorAll(sel).length >= 2, SEL_PULSE_FEUILLET, 30_000);
}

async function veille(page, nom, sel) {
  const a = await lire(page, sel);
  check(
    a?.nom === "rk-pulse" && a.etat === "running" && a.joue.includes("running"),
    `(a) ${nom} : fenetre visible, la pulsation TOURNE - controle positif (${JSON.stringify(a)})`,
  );
  await page.evaluate(() => window.__cacher(true));
  await attendre(page, (s) => getComputedStyle(document.querySelector(s)).animationPlayState === "paused", sel, 5_000);
  const b = await lire(page, sel);
  check(
    b?.etat === "paused" && b.joue.length > 0 && b.joue.every((x) => x === "paused"),
    `(b) ${nom} : fenetre CACHEE, la pulsation est EN PAUSE (${JSON.stringify(b)})`,
  );
  await page.evaluate(() => window.__cacher(false));
  await attendre(page, (s) => getComputedStyle(document.querySelector(s)).animationPlayState === "running", sel, 5_000);
  const c = await lire(page, sel);
  check(
    c?.etat === "running" && c.joue.includes("running"),
    `(c) ${nom} : fenetre de nouveau visible, la pulsation REPART (${JSON.stringify(c)})`,
  );
}

let s = null;
try {
  // ---------------------------------------------------------------------
  // PAGE 1 - MOUVEMENT AUTORISE : la veille, et les temoins des entrees
  // ---------------------------------------------------------------------
  s = await ouvrirPage("no-preference");
  await allerALaCarte(s.page);
  const carteLibre = await lire(s.page, SEL_CARTE);
  check(
    carteLibre?.nom === "rk-rise",
    `(d0) temoin : en mouvement autorise, la carte porte bien rk-rise (${carteLibre?.nom})`,
  );
  await allerALaFiche(s.page);
  const feuilletLibre = await lire(s.page, SEL_FEUILLET);
  check(
    feuilletLibre?.nom === "rk-fade",
    `(d0) temoin : en mouvement autorise, le feuillet porte bien rk-fade (${feuilletLibre?.nom})`,
  );
  await veille(s.page, "AssetCard", SEL_PULSE_FEUILLET);
  await ouvrirVue(s.page, "a-note.md", "project.asset.read");
  await veille(s.page, "DocumentView", SEL_PULSE_VUE);
  await revenirALaFiche(s.page);
  await ouvrirVue(s.page, "b-cadrage.docx", "project.asset.apercu");
  await veille(s.page, "ApercuView", SEL_PULSE_VUE);
  check(s.consoleErrors.length === 0, `page 1 : 0 erreur console (${s.consoleErrors.length})`);
  await s.close();
  s = null;

  // ---------------------------------------------------------------------
  // PAGE 2 - PREFERS-REDUCED-MOTION
  // ---------------------------------------------------------------------
  s = await ouvrirPage("reduce");
  check(
    await s.page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches),
    "R0: temoin - le navigateur emule bien prefers-reduced-motion: reduce",
  );
  const horsPresent = await attendre(s.page, (sel) => Boolean(document.querySelector(sel)), SEL_HORS_PROJETS, 30_000);
  const hors = await lire(s.page, SEL_HORS_PROJETS);
  check(
    horsPresent && hors?.nom === "rk-fade" && hors.dansProjets === false,
    `(e) ciblage : un rk-fade HORS de la surface projets (premier lancement) garde son animation - la regle n'a pas glisse en global (${JSON.stringify(hors)})`,
  );
  await allerALaCarte(s.page);
  const carte = await lire(s.page, SEL_CARTE);
  check(carte?.nom === "none", `(d) carte de la vitrine : rk-rise coupe (${carte?.nom})`);
  await allerALaFiche(s.page);
  const feuillet = await lire(s.page, SEL_FEUILLET);
  check(feuillet?.nom === "none", `(d) feuillet : rk-fade coupe (${feuillet?.nom})`);
  const pf = await lire(s.page, SEL_PULSE_FEUILLET);
  check(pf?.nom === "none", `(d) AssetCard : la pulsation est coupee (${pf?.nom})`);
  await ouvrirVue(s.page, "a-note.md", "project.asset.read");
  const pd = await lire(s.page, SEL_PULSE_VUE);
  check(pd?.nom === "none", `(d) DocumentView : la pulsation est coupee (${pd?.nom})`);
  await revenirALaFiche(s.page);
  await ouvrirVue(s.page, "b-cadrage.docx", "project.asset.apercu");
  const pa = await lire(s.page, SEL_PULSE_VUE);
  check(pa?.nom === "none", `(d) ApercuView : la pulsation est coupee (${pa?.nom})`);
  check(s.consoleErrors.length === 0, `page 2 : 0 erreur console (${s.consoleErrors.length})`);
} finally {
  await s?.close();
  await srv.stop?.();
  pont.arreter();
  fs.rmSync(WS, { recursive: true, force: true });
  fs.rmSync(REPO, { recursive: true, force: true });
}

done();
