// LE BUDGET DE RENDU DE L'ACCUEIL - refonte V7, lot 1c.
//
// Spec V7 §2 : "budget de rendu mesure sur l'accueil (4 sismographes + ciel) au
// lot 1, avant recette ... methode a poser par Claudette, temoin positif
// obligatoire". Voici la methode, fixee AVANT la mesure.
//
// CE QU'ON MESURE, en Chromium headless, sur l'accueil reel : quatre agents
// (un en cours, donc une onde ; un en attente, donc un pouls ; un au repos ; un
// arrete) et le ciel avec ses deux couches de nuages ; mouvement permis ;
// fenetre de 5 s apres 1 s de repos :
//  - le fil principal, par CDP (`Performance.getMetrics`, noms mesures par une
//    sonde le 11/09) : TaskDuration, ScriptDuration, LayoutDuration,
//    RecalcStyleDuration, et les COMPTES LayoutCount / RecalcStyleCount ;
//  - les taches longues (PerformanceObserver "longtask", pris en charge en
//    headless : meme sonde) ;
//  - les images : intervalles entre deux requestAnimationFrame.
//
// LE BUDGET, fixe avant la mesure :
//  - aucune tache longue (> 50 ms) sur la fenetre ;
//  - intervalle d'image maximal sous 100 ms (six images a 60 Hz) ;
//  - aucune mise en page PAR CRAN D'ANIMATION : au plus 2 mises en page sur
//    5 s (marge pour une horloge qui change de minute), la ou une animation de
//    hauteur en ferait des dizaines.
// Le temps du fil principal est MESURE et rapporte, sans seuil : en rendu
// logiciel, son chiffre absolu ne dit rien de la fenetre native.
//
// LES INVARIANTS : fenetre cachee, aucune animation en cours
// (document.getAnimations) ; mouvement reduit, aucune animation du tout.
//
// DEUX TEMOINS POSITIFS, dans le meme run :
//  - une charge connue (40 ms de calcul a chaque image) doit faire franchir le
//    budget : sans elle, un budget vert dirait "l'accueil est leger" aussi bien
//    que "l'instrument ne voit rien" ;
//  - l'egaliseur anime en HAUTEUR, comme la maquette (keyframes sur `height`),
//    doit faire monter le compte de mises en page : c'est ce que Flotte.tsx
//    evite en animant `transform`, et ce que ce vecteur doit savoir voir.
//
// WEBVIEW2 : NON MESURE. Le chromium du harnais rend en logiciel ; ses chiffres
// valent pour les PROPORTIONS et les invariants, pas pour la fenetre native.
// Decor par `rpc` avant chaque page (le pont est mono-client).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startPreview, launchPage, makeCheck } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-budget-"));
const USAGE = path.join(WS, "usage.json");
fs.writeFileSync(
  USAGE,
  JSON.stringify({
    limits: [
      { kind: "session", group: "session", percent: 68, severity: "normal", resets_at: "2026-09-11T20:10:00.000+00:00", scope: null, is_active: true },
      { kind: "weekly_all", group: "weekly", percent: 24, severity: "normal", resets_at: "2026-09-15T05:59:59.000+00:00", scope: null, is_active: false },
    ],
  }),
);
const pont = await demarrerPontDeTest({
  workspace: WS,
  env: { ROSTER_CHILD_PATH: ENFANT, BERLIOZ_USAGE_FIXTURE: USAGE, BERLIOZ_CHILD_TOUR_MS: "180000" },
});
for (const [slug, name] of [
  ["ouvrier", "Ouvrier"],
  ["demandeur", "Demandeur"],
  ["veilleur", "Veilleur"],
  ["eteint", "Eteint"],
]) {
  await pont.rpc("agent.create", { slug, name, description: "decor du budget", allowed_tools: ["Read"], claude_md: `# ${name}\n` });
}
const attendreStatut = async (slug, voulu) => {
  const fin = Date.now() + 15_000;
  while (Date.now() < fin) {
    if ((await pont.rpc("agent.status", { agent: slug }))?.status === voulu) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
};
for (const slug of ["ouvrier", "veilleur"]) {
  await pont.rpc("agent.start", { agent: slug });
  await attendreStatut(slug, "idle");
}
await pont.rpc("chat.send", { agent: "ouvrier", text: "travaille" });
const enCours = await attendreStatut("ouvrier", "working");
await pont.rpc("approval.seed", { agent: "demandeur", tool: "Bash", target: "git push", title: "pousser", risk: "medium", context: null });
check(enCours, "D0 le decor tient un agent en cours (son onde est dans la mesure)");

const srv = await startPreview({ command: pont.viteCommand() });

// Visibilite pilotable (comme verify/ciel.verif.mjs).
const VISIBILITE = () => {
  let v = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
  Object.defineProperty(document, "hidden", { configurable: true, get: () => v === "hidden" });
  window.__cacher = (c) => {
    v = c ? "hidden" : "visible";
    document.dispatchEvent(new Event("visibilitychange"));
  };
};

async function ouvrir(mouvement) {
  const s = await launchPage({ device: { width: 1440, height: 900 }, reducedMotion: mouvement, init: VISIBILITE });
  await s.page.goto(srv.baseUrl, { waitUntil: "domcontentloaded" });
  await s.page.waitForFunction(
    () =>
      !!document.querySelector('[data-agent="ouvrier"] .rk-sismo-onde') &&
      !!document.querySelector('[data-agent="demandeur"] .rk-sismo-pouls') &&
      !document.querySelector('[data-surface="rideau"]'),
    null,
    { timeout: 30_000 },
  );
  s.cdp = await s.page.context().newCDPSession(s.page);
  await s.cdp.send("Performance.enable");
  return s;
}

const NOMS = ["TaskDuration", "ScriptDuration", "LayoutDuration", "RecalcStyleDuration", "LayoutCount", "RecalcStyleCount"];
const metriques = async (s) => {
  const { metrics } = await s.cdp.send("Performance.getMetrics");
  return Object.fromEntries(NOMS.map((n) => [n, metrics.find((m) => m.name === n)?.value ?? NaN]));
};

/** Une fenetre de mesure : images, taches longues, animations en cours, et le
 *  fil principal par difference des metriques CDP. */
async function mesurer(s, ms = 5000) {
  await s.page.waitForTimeout(1000);
  const avant = await metriques(s);
  const page = await s.page.evaluate(
    (ms) =>
      new Promise((res) => {
        const deltas = [];
        let longues = 0;
        const po = new PerformanceObserver((l) => (longues += l.getEntries().length));
        po.observe({ type: "longtask" });
        let dernier = performance.now();
        const fin = dernier + ms;
        const image = (t) => {
          deltas.push(t - dernier);
          dernier = t;
          if (t < fin) requestAnimationFrame(image);
          else {
            po.disconnect();
            deltas.sort((a, b) => a - b);
            res({
              images: deltas.length,
              max: Math.round(deltas[deltas.length - 1]),
              p95: Math.round(deltas[Math.floor(deltas.length * 0.95)]),
              longues,
              animations: document.getAnimations().filter((a) => a.playState === "running").length,
            });
          }
        };
        requestAnimationFrame(image);
      }),
    ms,
  );
  const apres = await metriques(s);
  const d = (n) => apres[n] - avant[n];
  return {
    ...page,
    filPrincipal: Math.round((d("TaskDuration") / (ms / 1000)) * 1000) / 10, // % de la fenetre
    script: Math.round(d("ScriptDuration") * 1000),
    layoutMs: Math.round(d("LayoutDuration") * 1000),
    styleMs: Math.round(d("RecalcStyleDuration") * 1000),
    layouts: d("LayoutCount"),
    styles: d("RecalcStyleCount"),
  };
}
// LE P95 EST ARRIVE APRES LE PREMIER RUN, ET C'EST LE TEMOIN QUI L'A EXIGE.
// Premier run (11/09) : 40 ms de calcul a chaque image donnaient un regime
// soutenu a 20 images/s (p95 50 ms, fil principal 100 %), et ce regime PASSAIT
// le budget - aucune tache au-dela de 50 ms, maximum 50 ms sous 100. Le budget
// ne voyait que les a-coups, pas la lenteur continue. D'ou ce critere, le seuil
// d'usage : 95 % des images en moins de 34 ms, soit 30 images/s au moins.
const dans = (m) => m.longues === 0 && m.max < 100 && m.p95 < 34 && m.layouts <= 2;
const dire = (m) =>
  `${m.images} images, max ${m.max} ms (p95 ${m.p95}), ${m.longues} tache(s) longue(s), fil principal ${m.filPrincipal} %, ${m.layouts} mise(s) en page, ${m.styles} recalcul(s) de style, ${m.animations} animation(s) en cours`;

// ---------------------------------------------------------------------------
// LA MESURE, et ses deux temoins, dans la meme page
// ---------------------------------------------------------------------------
let visible = null;
{
  const s = await ouvrir("no-preference");
  try {
    visible = await mesurer(s);
    console.log(`  mesure, fenetre visible : ${dire(visible)}`);
    check(visible.animations >= 8, `temoin des invariants : fenetre visible, les animations vivent (${visible.animations} : deux couches de nuages, cinq barres d'onde, un pouls)`);
    check(dans(visible), `LE BUDGET TIENT : ${dire(visible)}`);

    await s.page.evaluate(() => window.__cacher(true));
    const cache = await mesurer(s);
    console.log(`  mesure, fenetre cachee : ${dire(cache)}`);
    check(cache.animations === 0, `fenetre cachee : aucune animation en cours (${cache.animations})`);
    await s.page.evaluate(() => window.__cacher(false));

    // TEMOIN 1 : une charge connue doit franchir le budget.
    await s.page.evaluate(() => {
      const bruler = () => {
        const t = performance.now();
        while (performance.now() - t < 40);
        if (window.__bruler) requestAnimationFrame(bruler);
      };
      window.__bruler = true;
      requestAnimationFrame(bruler);
    });
    const charge = await mesurer(s);
    await s.page.evaluate(() => (window.__bruler = false));
    console.log(`  mesure, charge injectee : ${dire(charge)}`);
    check(!dans(charge), `TEMOIN : 40 ms de calcul par image font franchir le budget (${dire(charge)}) - l'instrument SAIT ROUGIR`);

    // TEMOIN 2 : l'egaliseur de la maquette, anime en hauteur, se voit au
    // compte des mises en page.
    await s.page.addStyleTag({
      content:
        "@keyframes temoin-h{0%,100%{height:6px}50%{height:24px}} .rk-sismo-onde i{transform:none!important;animation-name:temoin-h!important}",
    });
    const hauteur = await mesurer(s);
    console.log(`  mesure, egaliseur en hauteur : ${dire(hauteur)}`);
    check(
      hauteur.layouts > visible.layouts + 10 && !dans(hauteur),
      `TEMOIN : l'egaliseur en hauteur (maquette) recalcule la mise en page (${hauteur.layouts} contre ${visible.layouts}) - le compte SAIT ROUGIR`,
    );
    check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" | ")}`);
  } finally {
    await s.close();
  }
}

// ---------------------------------------------------------------------------
// Mouvement reduit : aucune animation du tout
// ---------------------------------------------------------------------------
{
  const s = await ouvrir("reduce");
  try {
    const m = await mesurer(s, 2000);
    const toutes = await s.page.evaluate(() => document.getAnimations().length);
    console.log(`  mesure, mouvement reduit : ${dire(m)}`);
    check(toutes === 0, `mouvement reduit : aucune animation dans l'accueil (${toutes})`);
  } finally {
    await s.close();
  }
}

srv.stop();
pont.arreter();
fs.rmSync(WS, { recursive: true, force: true });
done();
