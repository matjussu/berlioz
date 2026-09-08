// Regression visuelle de la page GRAPHE (Lot 1), CLAIR et SOMBRE.
// Baselines : verify/__baselines__/graphe.png + graphe-sombre.png (generees sous
// WSL2, commitees).
//
// FLOTTE ISOLEE. La page GRAPHE montre TOUTE la flotte (state.order) : sa capture
// n'est deterministe que sur un workspace a la flotte CONNUE. On monte donc un
// pont dedie sur un workspace jetable et on cree quatre agents par le VERBE du
// produit (agent.create), fixes, dans un ordre fixe -> l'auto-layout (deterministe)
// les pose toujours aux memes cases. On ne partage PAS le workspace de visual.spec
// (qui accumule des agents au fil de ses tests), sinon le compte de noeuds
// dependrait de l'ordre des tests.
//
// CLAIR ET SOMBRE. Le theme suit prefers-color-scheme (src/lib/mode.ts applique la
// classe .dark au chargement). On pilote donc les deux baselines par le
// colorScheme de Playwright : clair par defaut, sombre via test.use.
//
// DETERMINISME. Les agents ne sont pas demarres : jetons NON MESURES, aucune
// session -> aucune horloge dans les cartes. Le seul noeud non deterministe est
// l'horloge de la barre haute (marquee data-horloge), MASQUEE - jamais un seuil
// laxiste a la place (meme geste que tableau-bord-projet / accueil-arbitrages).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, expect } from "../../.claude/verify-kit/test.mjs";
import { settle } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ongletHaut, appMontee } from "./portes.mjs";

let pont = null;
let WS = null;

const FLOTTE = [
  { slug: "jarvis", name: "Jarvis", description: "coordinateur" },
  { slug: "claudette", name: "Claudette", description: "dev" },
  { slug: "cm", name: "CM", description: "marketing" },
  { slug: "vera", name: "Vera", description: "veille X" },
];

test.beforeAll(async () => {
  WS = fs.mkdtempSync(path.join(os.tmpdir(), "graphe-visual-"));
  // Meme coordination de port que visual.spec : l'operateur pose VITE_BRIDGE_PORT
  // (herite par le front ET lu ici), le pont refuse 8790.
  const portFront = Number(process.env.VITE_BRIDGE_PORT) || null;
  pont = await demarrerPontDeTest({
    workspace: WS,
    portForce: portFront,
    // Grace watchdog allongee : la flotte est creee par rpc en beforeAll (clients
    // ephemeres) et chaque test recree son contexte de page ; on evite que le
    // moteur s'auto-termine dans l'intervalle sans client. On ne desarme rien.
    env: {
      ROSTER_CHILD_PATH: path.resolve("sidecar/test/berlioz-child.mjs"),
      ROSTER_WATCHDOG_GRACE_MS: "60000",
    },
  });
  for (const a of FLOTTE) await rpc("agent.create", a);
  // Topologie CONNUE (etoile depuis Jarvis, l'orchestrateur) pour que la capture
  // montre des aretes routees a angle droit : jarvis-claudette (horizontale),
  // jarvis-cm (verticale), jarvis-vera (diagonale -> route en Z avec jonctions).
  // Les trois cas de routage sont ainsi couverts par la baseline. Aucun trafic
  // n'est simule -> toutes les aretes sont pointillees (silencieuses), honnete.
  await rpc("agent.pairs", { agent: "jarvis", pairs: ["claudette", "cm", "vera"] });
});

/** Appel du moteur par une connexion EPHEMERE au pont. */
async function rpc(method, params) {
  const ws = new WebSocket(`ws://localhost:${pont.port}`);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", () => reject(new Error("dev-bridge injoignable")));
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

test.afterAll(() => {
  pont?.arreter();
  if (WS) fs.rmSync(WS, { recursive: true, force: true });
});

async function capturerGraphe(page, fichier) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForFunction(appMontee, { timeout: 30_000 });
  await ongletHaut(page, "Graphe");
  await page.waitForFunction(
    (n) => document.querySelectorAll('[data-surface="graphe"] [data-noeud]').length === n,
    FLOTTE.length,
    { timeout: 15_000 },
  );
  // Les trois aretes de l'etoile doivent etre chargees (graphe.lire) et rendues
  // avant la capture, sinon la baseline flake sur le graphe pas encore lu.
  await page.waitForFunction(
    () => document.querySelectorAll('[data-surface="graphe"] [data-arete]').length === 3,
    null,
    { timeout: 15_000 },
  );
  await settle(page);
  await expect(page).toHaveScreenshot(`${fichier}.png`, {
    fullPage: false,
    mask: [page.locator("[data-horloge]")],
  });
}

test("graphe, clair", async ({ page }) => {
  await capturerGraphe(page, "graphe");
});

test.describe("sombre", () => {
  test.use({ colorScheme: "dark" });
  test("graphe, sombre", async ({ page }) => {
    await capturerGraphe(page, "graphe-sombre");
  });
});
