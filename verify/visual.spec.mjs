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
    () => document.body.innerText.includes("Nouvel agent"),
    { timeout: 30_000 }
  );
  await settle(page);
  await expect(page).toHaveScreenshot("premier-lancement.png", { fullPage: false });
});

test("panneau rituels vide", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForFunction(() => document.body.innerText.includes("Rituels"), {
    timeout: 30_000,
  });
  await page.click("button:text-is('Rituels')");
  await page.waitForFunction(
    () => document.body.innerText.includes("Rituels existants"),
    { timeout: 10_000 }
  );
  await settle(page);
  await expect(page).toHaveScreenshot("rituels-vide.png", { fullPage: false });
});
