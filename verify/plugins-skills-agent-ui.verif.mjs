// VECTEUR UI : la section "Plugins et skills" des reglages d'un agent (2.7 UI).
// Prouve par l'ecran : la liste des plugins de l'agent (assigne/resolu), le sens
// "ne charge QUE ses plugins", et l'ajout/retrait avec effet differe.
//
// Assertions sur [data-surface="plugins-skills-agent"] uniquement (5e famille).
// Pont de test ISOLE sur port libre, jamais 8790. Usage : node verify/plugins-skills-agent-ui.verif.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startPreview, launchPage, makeCheck, gotoWithRetry, settle } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ouvrirAgent } from "./portes.mjs";

const { check, done } = makeCheck();
const OUT = "verify/captures";
fs.mkdirSync(OUT, { recursive: true });

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "plugins-ui-"));
const SLUG = "claudette";
fs.mkdirSync(path.join(WS, "agents", SLUG), { recursive: true });
fs.writeFileSync(
  path.join(WS, "agents", SLUG, "agent.json"),
  JSON.stringify({ slug: SLUG, name: SLUG, allowed_tools: ["Read"] }, null, 2) + "\n"
);
fs.writeFileSync(path.join(WS, "agents", SLUG, "CLAUDE.md"), "# claudette\n");

const pont = await demarrerPontDeTest({ workspace: WS });
let srv = null;
let s = null;
try {
  srv = await startPreview({ command: pont.viteCommand() });
  s = await launchPage({ device: "desktop" });
  await s.page.setViewportSize({ width: 1440, height: 980 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);

  await ouvrirAgent(s.page, SLUG);
  await s.page.click(`button[aria-label='Réglages de ${SLUG}']`);
  await s.page.waitForFunction(() => document.querySelector('[data-surface="plugins-skills-agent"]') !== null, { timeout: 20_000 });

  // ---------- P1 : la section liste les plugins du catalogue ----------
  await s.page.locator('[data-surface="plugins-skills-agent"] [data-plugin]').first().waitFor({ timeout: 20_000 });
  const ids = await s.page.$$eval('[data-surface="plugins-skills-agent"] [data-plugin]', (els) => els.map((e) => e.getAttribute("data-plugin")));
  check(ids.includes("vercel") && ids.length >= 5, `P1: le catalogue plugins est liste (recu ${JSON.stringify(ids)})`);

  // ---------- P2 : SES plugins sont marques, badge resolu ----------
  const attrVercel = await s.page.getAttribute('[data-plugin="vercel"]', "data-attribue");
  const resVercel = await s.page.getAttribute('[data-plugin="vercel"]', "data-resolu");
  check(attrVercel === "oui", `P2: vercel est attribue a claudette (${attrVercel})`);
  check(resVercel === "oui", `P2: vercel est resolu (installe dans le cache) (${resVercel})`);
  await settle(s.page, { extraMs: 300 });
  await s.page.locator('[data-surface="plugins-skills-agent"]').screenshot({ path: path.join(OUT, "plugins-skills.png") });

  // ---------- P3 : le sens "ne charge QUE ses plugins" est dit ----------
  const texte = (await s.page.innerText('[data-surface="plugins-skills-agent"]')).toLowerCase();
  check(/ne charge que|contexte/.test(texte), "P3: l'ecran explique que l'agent ne charge que ses plugins (separation de contexte)");

  // ---------- P4 : retirer un plugin -> effet differe annonce ----------
  check(attrVercel === "oui", "P4 (pre): vercel attribue avant retrait");
  await s.page.click('[data-plugin="vercel"]');
  const retire = await s.page
    .waitForFunction(() => document.querySelector('[data-plugin="vercel"]')?.getAttribute("data-attribue") === "non", { timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  check(retire, "P4: cliquer vercel le retire des plugins de l'agent");
  const apres = (await s.page.innerText('[data-surface="plugins-skills-agent"]')).toLowerCase();
  check(/prochain démarrage|prochain demarrage/.test(apres), "P4: le retrait annonce l'effet au prochain demarrage");
  await settle(s.page, { extraMs: 300 });
  await s.page.locator('[data-surface="plugins-skills-agent"]').screenshot({ path: path.join(OUT, "plugins-skills-apres.png") });

  // ---------- P5 : remettre ----------
  await s.page.click('[data-plugin="vercel"]');
  const remis = await s.page
    .waitForFunction(() => document.querySelector('[data-plugin="vercel"]')?.getAttribute("data-attribue") === "oui", { timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  check(remis, "P5: recliquer vercel le remet (toggle reversible)");

  check(s.consoleErrors.length === 0, `P6: 0 erreur console (${s.consoleErrors.join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srv) srv.stop();
  pont.arreter();
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
