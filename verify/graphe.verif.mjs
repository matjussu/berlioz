// VECTEUR GRAPHE (Lot 1) - ce qu'il juge : la page GRAPHE est ATTEIGNABLE depuis
// la barre haute, elle rend UN noeud par agent du roster (miroir du reel), un
// clic sur un noeud OUVRE l'agent (PanneauAgent), et rien ne crache d'erreur
// console. Il ne juge pas le style : c'est l'oracle vision qui lit la capture.
//
//   node verify/graphe.verif.mjs
//
// ZERO QUOTA : le superviseur tourne sur un workspace jetable avec la doublure
// d'enfant (sidecar/test/berlioz-child.mjs). Aucune session Agent SDK ouverte.
// La flotte est creee par le VERBE du produit (agent.create), jamais par une
// arborescence inventee.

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
import { ongletHaut } from "./portes.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-graphe-"));
const OUT = "verify/captures/graphe";
fs.mkdirSync(OUT, { recursive: true });

// Pont de test ISOLE sur un port libre, jamais 8790 (BACKLOG 6.17).
// WATCHDOG allonge : la doublure cree la flotte par rpc AVANT la page (chaque
// rpc est un client ephemere), et le PREMIER lancement de chromium (a froid) peut
// depasser la grace de 10s pendant laquelle plus aucun client n'est connecte -> le
// moteur s'auto-terminerait avant que la page arrive. On elargit la grace pour ce
// contexte de test lent ; on ne desarme PAS le watchdog (ce n'est pas ce qu'on juge).
const pont = await demarrerPontDeTest({
  workspace: WS,
  env: { ROSTER_CHILD_PATH: ENFANT, ROSTER_WATCHDOG_GRACE_MS: "60000" },
});
const srv = await startPreview({ command: pont.viteCommand() });

/** Appel du moteur par une connexion EPHEMERE (le pont est mono-client : une
 *  connexion gardee ouverte volerait sa place a la page). */
async function rpc(method, params) {
  const ws = new WebSocket(`ws://localhost:${pont.port}`);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", () => reject(new Error("pont injoignable")));
  });
  try {
    return await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 15_000);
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

const AGENTS = [
  { slug: "jarvis", name: "Jarvis", description: "coordinateur" },
  { slug: "claudette", name: "Claudette", description: "dev" },
  { slug: "cm", name: "CM", description: "marketing" },
  { slug: "vera", name: "Vera", description: "veille X" },
];
for (const a of AGENTS) await rpc("agent.create", a);
// Topologie CONNUE : etoile depuis Jarvis (orchestrateur) -> trois aretes (une
// horizontale, une verticale, une diagonale routee en Z). Ecrite par le VERBE du
// produit (agent.pairs), source unique - graphe.lire les relira.
await rpc("agent.pairs", { agent: "jarvis", pairs: ["claudette", "cm", "vera"] });

const s = await launchPage({ device: "desktop", reducedMotion: "reduce" });
try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(
    s.page,
    srv.baseUrl,
    () => document.querySelector('[data-surface="barre-haute"]') !== null,
  );

  // 1. L'onglet Graphe est atteignable et rend sa surface.
  await ongletHaut(s.page, "Graphe");
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="graphe"]') !== null,
    null,
    { timeout: 15_000 },
  );
  check(true, "surface graphe atteinte depuis la barre haute");

  // 2. Un noeud par agent du roster (miroir du reel, aucun invente).
  await s.page.waitForFunction(
    (n) => document.querySelectorAll('[data-noeud]').length === n,
    AGENTS.length,
    { timeout: 15_000 },
  );
  const noeuds = await s.page.$$eval('[data-noeud]', (els) =>
    els.map((e) => e.getAttribute("data-noeud")).sort(),
  );
  check(
    noeuds.length === AGENTS.length &&
      AGENTS.every((a) => noeuds.includes(a.slug)),
    `un noeud par agent : [${noeuds.join(", ")}]`,
  );

  // 2b. Les aretes du graphe de communication (graphe.lire) sont routees et
  //     rendues DERRIERE les noeuds. Trois pour l'etoile depuis Jarvis.
  await s.page.waitForFunction(
    () => document.querySelectorAll('[data-arete]').length === 3,
    null,
    { timeout: 15_000 },
  );
  const aretes = await s.page.$$eval('[data-arete]', (els) =>
    els.map((e) => e.getAttribute("data-arete")).sort(),
  );
  check(aretes.length === 3, `trois aretes routees (etoile depuis jarvis) : [${aretes.join(", ")}]`);

  await settle(s.page, { extraMs: 300 });
  await s.page.screenshot({ path: path.join(OUT, "graphe-clair.png") });

  // 2c. AU REPOS : aucune arete n'est PLEINE (aucun echange). C'est ce que le
  //     vecteur PEUT prouver ici. Le passage pointille -> PLEIN et le point
  //     vermillon sur un vrai bus.message ne se testent PAS dans ce harnais : le
  //     pont de dev est MONO-CLIENT (le DERNIER client connecte recoit les push),
  //     donc toute connexion rpc ephemere ouverte pour DECLENCHER un echange
  //     (agent.start, bus.publish) vole le flux d'evenements a la page, qui rate le
  //     bus.message - un artefact du harnais, pas du produit (en prod l'app est le
  //     client unique). La chaine est couverte AUTREMENT : capterPulse partage
  //     EXACTEMENT le case reducer "bus.message" avec capterTrafic (le fil de
  //     conversation, prouve en prod) et est teste pur (pulse-graphe.test.mjs) ;
  //     styleArete (plein/pointille) + pointSurTrajet (le point qui circule) sont
  //     testes purs. Non-verifie en harnais, note au registre (BACKLOG 4.7).
  const pleinAuRepos = await s.page.$$eval(
    '[data-couche="graphe"] polyline[data-trafic="recent"]',
    (els) => els.length,
  );
  check(pleinAuRepos === 0, `au repos (aucun echange) toutes les aretes sont pointillees (plein=${pleinAuRepos})`);

  // 2d. LOT 4 : drag d'un noeud, pan du fond, zoom molette, recentrer. On agit
  //     APRES la capture (etat au repos) : ces gestes modifient l'etat.
  //     DRAG : jarvis se deplace du delta (a zoom 1, delta ecran = delta monde).
  const boiteAvant = await s.page.locator('[data-noeud="jarvis"]').boundingBox();
  await s.page.mouse.move(boiteAvant.x + 20, boiteAvant.y + 20);
  await s.page.mouse.down();
  await s.page.mouse.move(boiteAvant.x + 20 + 130, boiteAvant.y + 20 + 90, { steps: 6 });
  await s.page.mouse.up();
  const boiteApres = await s.page.locator('[data-noeud="jarvis"]').boundingBox();
  check(
    Math.abs(boiteApres.x - boiteAvant.x - 130) < 20 && Math.abs(boiteApres.y - boiteAvant.y - 90) < 20,
    `drag deplace le noeud du delta (dx=${Math.round(boiteApres.x - boiteAvant.x)}, dy=${Math.round(boiteApres.y - boiteAvant.y)})`,
  );

  // PAN : glisser un coin VIDE (haut-gauche) deplace la couche transformee. On
  //   mesure le CADRE (le svg le remplit ; `... svg` matcherait aussi les avatars).
  const svgBoite = await s.page.locator('[data-surface="graphe"]').boundingBox();
  await s.page.mouse.move(svgBoite.x + 40, svgBoite.y + 40);
  await s.page.mouse.down();
  await s.page.mouse.move(svgBoite.x + 40 + 90, svgBoite.y + 40 + 50, { steps: 5 });
  await s.page.mouse.up();
  const tPan = await s.page.getAttribute('[data-couche="graphe"]', "transform");
  check(/translate\((?!0 0\))/.test(tPan ?? ""), `pan deplace la couche (${tPan})`);

  // ZOOM molette : l'echelle passe au-dessus de 1.
  await s.page.mouse.move(svgBoite.x + svgBoite.width / 2, svgBoite.y + svgBoite.height / 2);
  await s.page.mouse.wheel(0, -120);
  const tZoom = await s.page.getAttribute('[data-couche="graphe"]', "transform");
  check(/scale\((1\.[1-9]\d*|[2-9])/.test(tZoom ?? ""), `zoom molette agrandit l'echelle (${tZoom})`);

  // RECENTRER : la vue revient a l'origine (les positions memorisees restent).
  await s.page.click("[data-recentrer]");
  const tRecentre = await s.page.getAttribute('[data-couche="graphe"]', "transform");
  check(/translate\(0 0\)\s*scale\(1\)/.test(tRecentre ?? ""), `recentrer remet la vue a l'origine (${tRecentre})`);

  // 3. Clic sur un noeud (sans drag) = ouverture de l'agent, comme le registre
  //    de l'accueil. Le PanneauAgent est monte par RosterWindow.
  await s.page.click('[data-noeud="claudette"]');
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="panneau-agent"]') !== null,
    null,
    { timeout: 15_000 },
  );
  check(true, "clic sur un noeud ouvre le PanneauAgent de l'agent");

  // 4. Aucune erreur console sur tout le scenario.
  check(s.consoleErrors.length === 0, `0 erreur console (${s.consoleErrors.length})`);
} finally {
  await s.close();
  pont.arreter();
  fs.rmSync(WS, { recursive: true, force: true });
}
done();
