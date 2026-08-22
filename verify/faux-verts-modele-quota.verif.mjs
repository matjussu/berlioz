// VECTEUR FAUX-VERTS (Lot 2) - deux mensonges d'affichage que ce lot corrige.
//
//  D5    la barre d'etat (et le rappel de session des reglages) doivent montrer
//        le modele REELLEMENT monte (model_usage.primary = cle de result.modelUsage)
//        et non l'ECHO de la requete (system/init.model). Turn-requiring : si
//        aucun tour n'a eu lieu -> NonMesure, jamais l'echo ni le configure.
//  QUOTA une valeur issue de l'AMORCAGE (usage_EXPERIMENTAL, API SDK instable)
//        doit se rendre NON MESUREE (hachure), jamais comme un pourcentage
//        mesure. Une vraie fenetre mesuree (rate_limit_event) reste un %.
//
// CONDITION REELLE, ZERO MOCK D'ETAT. Une doublure d'enfant (child-faux-verts.mjs)
// rejoue au format exact du SDK : un system/init dont le model est un ECHO, un
// result dont la cle modelUsage est un modele DIFFERENT (le reel), une fenetre de
// quota MESUREE (five_hour) et une fenetre AMORCEE (seven_day_opus). Zero session
// SDK, zero quota reel.
//
// FALSIFICATION (regle 9). Le vecteur asserte le comportement CORRIGE. Relance-le
// avec un levier pour le faire ROUGIR (il rejoue le faux-vert) :
//
//   node verify/faux-verts-modele-quota.verif.mjs                                  -> VERT
//   BERLIOZ_SABOTAGE=barre-modele-echo node ...                                    -> ROUGE (D5)
//   BERLIOZ_SABOTAGE=quota-amorce-affichee-mesuree node ...                        -> ROUGE (quota)
//
// Le run sans levier est le controle positif de chaque run avec levier (meme
// decor, seul le levier change).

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
import { appMontee, ouvrirAgent } from "./portes.mjs";
import { ECHO, REEL, AMORCE_UTIL, MESURE_UTIL } from "./child-faux-verts.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("verify/child-faux-verts.mjs");
const OUT = path.join("verify/captures/berlioz-lot2");
fs.mkdirSync(OUT, { recursive: true });

const CONFIGURE = "claude-configure-choisi"; // modele CONFIGURE, != echo, != reel
const SABOTAGE = process.env.BERLIOZ_SABOTAGE ?? "";
const initStorage = SABOTAGE ? { "roster:ui-sabotage": SABOTAGE } : undefined;

const WS = path.join(os.tmpdir(), "berlioz-lot2-ws");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

const pont = await demarrerPontDeTest({ workspace: WS, env: { ROSTER_CHILD_PATH: ENFANT } });
const srv = await startPreview({ command: pont.viteCommand() });

let s;
try {
  // Agent cree avec un modele CONFIGURE distinct du reel et de l'echo, puis
  // demarre : la doublure emet init(echo) + result(modelUsage reel) + quotas.
  await pont.rpc("agent.create", { slug: "essai", name: "Essai", description: "faux-verts" });
  // Le modele CONFIGURE se pose par le verbe de confort (agent.create l'ignore) ;
  // il doit differer du reel monte pour que "Session en cours sur X" apparaisse.
  await pont.rpc("agent.update", { agent: "essai", model: CONFIGURE });
  await pont.rpc("agent.start", { agent: "essai" });

  // CONTROLE SERVEUR AVANT L'ECRAN : on confirme que la doublure a bien peuple
  // model_usage cote moteur. Sans ca, un "la barre ne montre pas le reel" ne
  // distinguerait pas "l'UI ment" de "le moteur n'a rien mesure".
  let reelMesureServeur = false;
  for (let i = 0; i < 50 && !reelMesureServeur; i++) {
    const obs = await pont.rpc("agent.observe.all").catch(() => []);
    const e = (obs ?? []).find((o) => o.slug === "essai");
    if (e?.model_usage?.primary === REEL) reelMesureServeur = true;
    else await new Promise((r) => setTimeout(r, 100));
  }
  check(reelMesureServeur, `S0(serveur): le moteur a mesure model_usage.primary = ${REEL} (controle positif)`);

  s = await launchPage({ device: "desktop", reducedMotion: "reduce", ...(initStorage ? { initStorage } : {}) });
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, appMontee);

  // ===================== D5 : la barre montre le modele REEL =====================
  await ouvrirAgent(s.page, "Essai");
  const panneau = s.page.locator('[data-surface="panneau-agent"]');
  // Attendre que le modele soit rendu (turn-requiring). Sous "barre-modele-echo"
  // c'est l'ECHO qui sera rendu -> cette attente du reel expire -> rouge.
  let barreReel = true;
  try {
    await s.page.waitForFunction(
      (reel) => document.querySelector('[data-surface="panneau-agent"]')?.textContent?.includes(reel),
      REEL,
      { timeout: 8000 },
    );
  } catch {
    barreReel = false;
  }
  check(barreReel, `D5-barre: la barre d'etat montre le modele reel (${REEL})`);
  const txtPanneau = await panneau.innerText().catch(() => "");
  check(!txtPanneau.includes(ECHO), `D5-barre: la barre ne montre PAS l'echo (${ECHO})`);
  check(!txtPanneau.includes(CONFIGURE), `D5-barre: la barre ne montre pas non plus le configure comme reel (${CONFIGURE})`);
  await s.page.screenshot({ path: path.join(OUT, `d5-barre-modele${SABOTAGE ? "-SABOTE" : ""}.png`) });

  // ===================== D5 : rappel de session dans les Reglages =====================
  await s.page.click('button[aria-label="Réglages de Essai"]');
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="reglages-agent"]') !== null,
    null,
    { timeout: 15000 },
  );
  const txtReglages = await s.page.locator('[data-surface="reglages-agent"]').innerText().catch(() => "");
  check(
    txtReglages.includes(`Session en cours sur ${REEL}`),
    `D5-reglages: "Session en cours sur ${REEL}" (le reel, pas l'echo)`,
  );
  check(!txtReglages.includes(ECHO), `D5-reglages: ne montre pas l'echo (${ECHO})`);
  // Fermer les reglages pour degager la barre haute.
  await s.page.click('[data-surface="reglages-agent"] button[aria-label^="Fermer"]').catch(() => {});
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="reglages-agent"]') === null,
    null,
    { timeout: 10000 },
  ).catch(() => {});

  // ===================== QUOTA : amorce non-mesuree, mesure = % =====================
  const bh = s.page.locator('[data-surface="barre-haute"]');
  await settle(s.page, { extraMs: 300 });
  const txtBh = await bh.innerText().catch(() => "");
  // La fenetre MESUREE (five_hour) reste un pourcentage : controle positif que
  // le pipeline quota fonctionne et que seul l'amorce est masque.
  check(new RegExp(`${MESURE_UTIL}\\s*%`).test(txtBh), `quota: la fenetre mesuree (five_hour) affiche ${MESURE_UTIL} %`);
  // La fenetre AMORCEE se rend NON MESUREE (aria-label porte "amorçage"), jamais
  // le pourcentage d'amorce. Sous "quota-amorce-affichee-mesuree" -> % -> rouge.
  const amorceNonMesuree = await bh.locator('[aria-label*="amorçage"]').count();
  check(amorceNonMesuree === 1, "quota: la fenetre amorcee est rendue NON MESUREE (hachure + titre amorçage)");
  check(!new RegExp(`${AMORCE_UTIL}\\s*%`).test(txtBh), `quota: la valeur d'amorce (${AMORCE_UTIL} %) n'est PAS affichee comme mesuree`);
  await s.page.screenshot({ path: path.join(OUT, `quota-amorce${SABOTAGE ? "-SABOTE" : ""}.png`) });

  // Erreurs console : pas de rupture transport attendue ici (le pont vit tout du long).
  check(s.consoleErrors.length === 0, `console: 0 erreur (${s.consoleErrors.join(" | ")})`);
} finally {
  if (s) await s.close();
  pont.arreter();
  srv.stop();
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
