// VECTEUR C6 - MORT DU MOTEUR EN COURS DE SESSION.
//
// Ce que ce vecteur juge : quand le moteur (dev-bridge/superviseur) meurt ALORS
// QUE la fenetre a DEJA atteint "ready", l'ecran de secours prend la main - avec
// la raison mot-pour-mot et le bouton "Redemarrer le moteur" atteignable - au
// lieu de laisser le fil affiche avec tous les agents faussement "arretes".
//
// Le trou (audit 22/08) : la garde d'affichage etait `state.phase !== "ready"`
// seule (RosterWindow.tsx). `phase` ne passe "ready" qu'une fois et n'est jamais
// remis non-ready ; host.down remet chaque agent a "stopped" mais ne touche pas
// `phase`. Une mort EN session n'etait donc pas surfacee, et restartHost (seul
// dans ConnectingState) devenait inatteignable. Le boot, lui, etait deja couvert
// (phase "connecting" -> berlioz-surfaces.verif.mjs, capture 16-moteur-injoignable).
//
// CONDITION REELLE, ZERO MOCK. Le dev-bridge est un VRAI process (doublure
// d'enfant berlioz-child.mjs, zero quota) : on le TUE en cours de session, la
// page recoit un vrai host.down par la fermeture de son WebSocket. C'est
// exactement l'environnement de production du transport, pas un stub d'etat.
//
// FALSIFICATION (regle 9). Le vecteur asserte le comportement CORRIGE. Relance-le
// avec le levier pour le faire ROUGIR : il rejoue l'etat fautif du 22/08 (8d6b8e7).
//
//   node verify/moteur-mort-session.verif.mjs                                  -> VERT
//   BERLIOZ_SABOTAGE=moteur-mort-session-muet node verify/moteur-mort-session.verif.mjs  -> ROUGE (S2)
//
// Sous le levier, la garde retombe a `phase !== "ready"` seule : l'ecran de
// secours n'apparait plus et S2 expire. Sans levier vert, avec levier rouge :
// la preuve mesure bien la garde, pas autre chose. Le run sans levier EST le
// controle positif du run avec levier (meme declencheur, seul le levier change).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
} from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { appMontee } from "./portes.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const OUT = path.join("verify/captures/berlioz-c6");
fs.mkdirSync(OUT, { recursive: true });

// Levier de falsification, propage a la page par localStorage (uiSabotage.ts lit
// la cle `roster:ui-sabotage`, une fois, au chargement du module). Absent = run
// normal (doit etre vert).
const SABOTAGE = process.env.BERLIOZ_SABOTAGE ?? "";
const initStorage = SABOTAGE ? { "roster:ui-sabotage": SABOTAGE } : undefined;

// Prises INDEPENDANTES DU STYLE : la racine de chaque surface porte un
// data-surface ; on ne s'accroche ni a un texte ni a une classe de teinte.
const surfaceVisible = (nom) =>
  new Function(`return !!document.querySelector('[data-surface=${JSON.stringify(nom)}]')`);
const surfaceAbsente = (nom) =>
  new Function(`return !document.querySelector('[data-surface=${JSON.stringify(nom)}]')`);

const WS = path.join(os.tmpdir(), "berlioz-c6-ws");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

const pont = await demarrerPontDeTest({ workspace: WS, env: { ROSTER_CHILD_PATH: ENFANT } });
const srv = await startPreview({ command: pont.viteCommand() });

let s;
try {
  // Deux agents, crees par le VERBE du produit (jamais une arborescence
  // inventee) : l'accueil est monte (pas l'ecran de premier lancement), et on
  // les verra passer faussement "arretes" sous le levier.
  await pont.rpc("agent.create", { slug: "jarvis", name: "Jarvis", description: "orchestration" });
  await pont.rpc("agent.create", { slug: "claudette", name: "Claudette", description: "developpement" });

  s = await launchPage({
    device: "desktop",
    reducedMotion: "reduce",
    ...(initStorage ? { initStorage } : {}),
  });
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, appMontee);

  // ---------- S0 : l'instrument part du BON etat ----------
  // Moteur vivant -> le fil/roster est affiche, PAS l'ecran de secours. Une
  // preuve qui ne distingue pas l'avant de l'apres ne prouve rien.
  check(await s.page.evaluate(appMontee), "S0: app montee (barre-haute), phase ready atteinte");
  check(
    await s.page.evaluate(surfaceAbsente("moteur-injoignable")),
    "S0: moteur vivant -> aucun ecran de secours",
  );

  // ---------- S1 : LE MOTEUR MEURT EN COURS DE SESSION ----------
  // On tue le dev-bridge : la page recoit un vrai host.down par la fermeture de
  // son WebSocket. Le serveur vite, lui, reste debout (seul le moteur meurt).
  pont.arreter();
  await new Promise((r) =>
    pont.bridge.exitCode !== null || pont.bridge.signalCode !== null
      ? r()
      : pont.bridge.once("exit", r),
  );

  // ---------- S2 : l'ecran de secours prend la main (LE FIX) ----------
  // Sous le levier, cette attente EXPIRE (garde retombee a phase!=="ready") et
  // le vecteur rougit ici - c'est le comportement voulu de la falsification.
  let secours = true;
  try {
    await s.page.waitForFunction(surfaceVisible("moteur-injoignable"), null, { timeout: 8_000 });
  } catch {
    secours = false;
  }
  check(
    secours,
    "S2: mort mid-session -> l'ecran de secours prend la main (FIX ; DOIT rougir sous le levier)",
  );

  if (secours) {
    await settle(s.page, { extraMs: 300 });
    const ctx = await s.page.getAttribute('[data-surface="moteur-injoignable"]', "data-contexte");
    check(ctx === "session", `S2: cadre distinct 'mort en session' (data-contexte=${ctx})`);
    check(
      (await s.page.locator('[data-action="redemarrer-moteur"]').count()) === 1,
      "S2: le bouton Redemarrer le moteur est atteignable",
    );
    const txt = await s.page.evaluate(() => document.body.innerText);
    check(
      /Le moteur s'est arrêté/i.test(txt) && !/Le moteur n'a pas démarré/i.test(txt),
      "S2: titre distinct mort-en-session, pas le titre du boot",
    );
    const raison = await s.page.evaluate(() =>
      document
        .querySelector('[data-surface="moteur-injoignable"] .rk-prose-fort')
        ?.textContent?.trim(),
    );
    check(!!raison, `S2: la raison du moteur est affichee mot-pour-mot (${raison ?? "vide"})`);
    check(
      await s.page.evaluate(surfaceAbsente("barre-haute")),
      "S2: takeover plein - le fil/roster n'est plus affiche derriere",
    );
    await s.page.screenshot({ path: path.join(OUT, "moteur-mort-session.png") });
  } else {
    // Sous le levier : on garde la trace du mensonge (fil affiche, agents
    // faussement 'arretes'), lisible a l'oeil meme quand S2 est rouge.
    check(
      await s.page.evaluate(appMontee),
      "S2(sabote): le fil/roster reste affiche - le mensonge exact du 22/08",
    );
    await s.page.screenshot({ path: path.join(OUT, "moteur-mort-session-SABOTE.png") }).catch(() => {});
  }

  // ---------- S3 : erreurs console ----------
  // La rupture du transport EST attendue (le pont est mort) : ce serait un
  // critere faux de l'interdire. On exige l'absence de TOUTE AUTRE erreur.
  const parasites = s.consoleErrors.filter(
    (e) => !/websocket|ws:\/\/|1006|closed|econnrefused|failed to fetch|dev-bridge|load resource/i.test(e),
  );
  check(parasites.length === 0, `S3: aucune erreur console hors rupture transport (${parasites.join(" | ")})`);
} finally {
  if (s) await s.close();
  pont.arreter();
  srv.stop();
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
