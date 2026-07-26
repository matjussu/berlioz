// Regression visuelle POC Roster - etats DETERMINISTES du mode navigateur.
// Baselines : verify/__baselines__/ (generees sous WSL2, commitees).
//
// Remplace la spec "AgentDesk" du design d'avant la refonte, morte depuis
// (elle attendait un texte qui n'existe plus : elle ne pouvait plus passer,
// donc ne surveillait plus rien).
//
// La spec monte ELLE-MEME le pont de dev sur un workspace jetable VIDE :
// les etats captures (premier lancement, panneau rituels vide) sont
// deterministes - aucune date, aucun contenu variable.
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, expect } from "/home/matteo_linux/projets/.claude/verify-kit/test.mjs";
import { settle } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";
import { ouvrirReglage, appMontee } from "./portes.mjs";

let bridge = null;
let WS = null;

test.beforeAll(async () => {
  try {
    execSync("fuser -k 8790/tcp 2>/dev/null");
  } catch {
    /* port libre */
  }
  WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-visual-"));
  bridge = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, ROSTER_WORKSPACE: WS },
  });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("dev-bridge timeout")), 10_000);
    bridge.stdout.on("data", (d) => {
      if (String(d).includes("ws://")) {
        clearTimeout(t);
        resolve();
      }
    });
  });
});

test.afterAll(() => {
  bridge?.kill();
  if (WS) fs.rmSync(WS, { recursive: true, force: true });
});

test("premier lancement (2d)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("nouvel agent"),
    { timeout: 30_000 }
  );
  await settle(page);
  await expect(page).toHaveScreenshot("premier-lancement.png", { fullPage: false });
});

test("panneau rituels vide", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForFunction(appMontee, { timeout: 30_000 });
  await ouvrirReglage(page, "rituels");
  await page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("rituels existants"),
    { timeout: 10_000 }
  );
  await settle(page);
  await expect(page).toHaveScreenshot("rituels-vide.png", { fullPage: false });
});

// ---------------------------------------------------------------------------
// Surfaces ajoutees avec la repalettisation Berlioz (2026-07-26).
//
// Pourquoi ces quatre-la et pas d'autres : sur un espace de travail VIDE, ce
// sont les seules qui soient deterministes (aucune date, aucun contenu
// variable, aucun avatar - les avatars sont deterministes eux aussi, mais ils
// n'apparaissent qu'avec des agents, donc avec un espace garni).
//
// Ce qu'elles gardent : la derive silencieuse du mode CLAIR. C'est le mode qui
// n'avait jamais ete vu avant ce lot, donc celui ou une regression passerait
// inapercue le plus longtemps.
// ---------------------------------------------------------------------------

// Le savoir de navigation vit dans verify/portes.mjs : ces surfaces ont
// demenage de la colonne laterale vers l'onglet Reglages avec la refonte du
// 26/07, et un seul endroit le sait.
const panneau = (nom, porte, fichier) =>
  test(nom, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.waitForFunction(appMontee, { timeout: 30_000 });
    await ouvrirReglage(page, porte);
    await page.waitForFunction(
      (s) => document.querySelector(`[data-surface="${s}"]`) !== null,
      fichier,
      { timeout: 15_000 },
    );
    await settle(page);
    await expect(page).toHaveScreenshot(`${fichier}.png`, { fullPage: false });
  });

panneau("panneau canaux vide", "canaux", "canaux");
panneau("panneau regles vide", "regles", "regles");
panneau("panneau vue mobile", "mobile", "vue-mobile");

test("creation d'agent", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForFunction(
    () => document.querySelector('[data-surface="premier-lancement"]') !== null,
    { timeout: 30_000 },
  );
  await page.click("[data-surface='premier-lancement'] button:text-is('Nouvel agent')");
  await page.waitForFunction(
    () => document.querySelector('[data-surface="creation-agent"]') !== null,
    { timeout: 15_000 },
  );
  await settle(page);
  await expect(page).toHaveScreenshot("creation-agent.png", { fullPage: false });
});
