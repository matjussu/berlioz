// Verif interactions POC Roster en MODE NAVIGATEUR (vite dev + dev-bridge).
// Scenario : app chargee -> supervisor connecte -> agent Main "pret" ->
// aller-retour de chat reel (session Agent SDK) -> 0 erreur console.
// Usage : node verify/roster-ui.verif.mjs  (depuis la racine du projet)

import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
} from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

const { check, done } = makeCheck();
fs.mkdirSync("verify/captures", { recursive: true });

// dev-bridge (port 8790) : kill par port puis lancement propre
try {
  execSync("fuser -k 8790/tcp 2>/dev/null");
} catch {
  /* port libre */
}
const bridge = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
  stdio: ["ignore", "pipe", "inherit"],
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

// vite binaire direct : pnpm ne relaie pas --port de facon fiable ici, et
// la config force strictPort (le CLI --port doit primer explicitement)
const srv = await startPreview({
  command: "./node_modules/.bin/vite --port {port} --strictPort",
});
const s = await launchPage({ device: "desktop" });

try {
  await gotoWithRetry(s.page, srv.baseUrl, () =>
    document.body.innerText.includes("AgentDesk")
  );
  check(true, "app chargee, supervisor connecte (workspace affiche)");

  // agent Main demarre par l'app -> badge "pret"
  await s.page.waitForFunction(
    () => document.body.innerText.includes("pret"),
    { timeout: 30_000 }
  );
  check(true, 'agent Main demarre (badge "pret")');
  const sessionShown = await s.page.evaluate(() =>
    document.body.innerText.includes("session ")
  );
  check(sessionShown, "session id affiche dans la sidebar (resume actif)");

  await settle(s.page);
  await s.page.screenshot({ path: "verify/captures/browser-idle.png" });

  // aller-retour de chat reel
  await s.page.fill("textarea", 'Reponds exactement : "OK ROSTER" et rien d\'autre.');
  await s.page.click("button:has-text('Envoyer')");
  await s.page.waitForFunction(
    () => document.body.innerText.includes("OK ROSTER"),
    { timeout: 60_000 }
  );
  check(true, "reponse assistant recue en streaming (OK ROSTER)");

  // fin de tour : indicateur "repond..." disparu, badge repasse "pret"
  await s.page.waitForFunction(
    () =>
      !document.body.innerText.includes("repond...") &&
      document.body.innerText.includes("pret"),
    { timeout: 15_000 }
  );
  // le bouton se reactive des qu'un texte est saisi (il est disabled input vide)
  await s.page.fill("textarea", "test");
  await s.page.waitForFunction(
    () => !document.querySelector("main button")?.disabled,
    { timeout: 5_000 }
  );
  await s.page.fill("textarea", "");
  check(true, 'fin de tour propre (badge "pret", bouton reactive sur saisie)');

  await settle(s.page);
  await s.page.screenshot({ path: "verify/captures/browser-chat.png" });

  check(
    s.consoleErrors.length === 0,
    `0 erreur console (${s.consoleErrors.length} constatee(s))`
  );
  if (s.consoleErrors.length) console.error(s.consoleErrors);
} finally {
  await s.close();
  srv.stop();
  bridge.kill();
}
done();
