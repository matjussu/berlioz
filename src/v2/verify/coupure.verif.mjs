// Le service absent, arrêté puis relancé, le jeton refusé, et un premier lancement. Contre le
// vrai service, dans un dossier jetable, sans agent : `pnpm --dir service install` d'abord.
// Demande la page à `BASE`, comme les autres scénarios, puis au service lui-même : sa politique de sécurité compte.
// Falsification : BERLIOZ_SABOTAGE=politique (la page servie ne peut plus demander si le service est là).
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BASE, construirePage, launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const PORT = 8797;
const racine = fs.mkdtempSync(path.join(os.tmpdir(), "ecrans-coupure-"));
const dossier = path.join(racine, "berlioz");
// Un « Claude Code » qui échoue : le service le tient pour absent.
const faux = path.join(racine, "claude");
const repond = (suite) => fs.writeFileSync(faux, `#!/bin/sh\n${suite}\n`, { mode: 0o755 });
repond("exit 1");

construirePage(path.join(racine, "page"));
if (process.env.BERLIOZ_SABOTAGE === "politique") {
  // Deux politiques valent ensemble : celle-ci retire à la page ce que le service lui accorde en plus de la liaison.
  const html = path.join(racine, "page", "v2.html");
  fs.writeFileSync(html, fs.readFileSync(html, "utf8").replace("<head>", `<head><meta http-equiv="Content-Security-Policy" content="connect-src ws://127.0.0.1:${PORT}">`));
}

let service = null;
// Réussi, raté ou interrompu : ni service ni dossier derrière soi.
process.on("exit", () => {
  service?.kill("SIGKILL");
  fs.rmSync(racine, { recursive: true, force: true });
});
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => process.exit(1));
const demarrer = () =>
  new Promise((ok, non) => {
    service = spawn(process.execPath, [fileURLToPath(new URL("../../../service/bin/berlioz-service.mjs", import.meta.url))], {
      env: { ...process.env, HOME: racine, BERLIOZ_HOME: dossier, BERLIOZ_PORT: String(PORT), BERLIOZ_CLAUDE: faux, BERLIOZ_WINDOW: path.join(racine, "page") },
    });
    service.once("exit", (code) => non(new Error(`le service s'est arrêté (${code})`)));
    service.stdout.on("data", (d) => /ws:\/\//.test(d) && ok());
  });
const arreter = () =>
  new Promise((ok) => {
    if (!service || service.exitCode !== null) return ok();
    service.removeAllListeners("exit");
    service.once("exit", ok);
    service.kill("SIGTERM");
  });
const adresse = (jeton) => `${BASE}/v2.html?port=${PORT}${jeton ? `&jeton=${jeton}` : "&jeton="}`;

const s = await launchPage({ device: "desktop" });
const { page } = s;
const ecran = page.locator('[data-surface="injoignable"]');
try {
  await page.goto(adresse("rien"));
  await ecran.waitFor();
  check((await ecran.getAttribute("data-motif")) === "absent", "service arrêté : la fenêtre le dit");
  await demarrer();
  await page.locator('[data-surface="injoignable"][data-motif="refuse"]').waitFor({ timeout: 10000 });
  check(/refuses this window/i.test(await ecran.innerText()), "service là, mauvais jeton : elle dit qu'il la refuse");
  await page.goto(adresse(""));
  await page.locator('[data-surface="injoignable"][data-motif="sans-jeton"]').waitFor();
  check(/token is missing/i.test(await ecran.innerText()), "sans jeton : elle le dit aussi");

  const { jeton } = JSON.parse(fs.readFileSync(path.join(dossier, "service.json"), "utf8"));
  await ecran.locator('input[name="jeton"]').fill(jeton);
  await ecran.getByRole("button", { name: "Try" }).click();
  await page.locator('[data-surface="accueil"]').waitFor();
  check((await page.locator("[data-coupure]").count()) === 0, "le bon jeton collé, elle se branche");

  await page.locator('[data-harnais="absent"]').waitFor();
  check((await page.locator('[data-harnais="absent"]').boundingBox()).y < (await page.locator('[data-surface="accueil"]').boundingBox()).y, "Claude Code absent : dit avant tout le reste");
  repond('echo "2.1.100 (Claude Code)"');
  const ancien = page.locator('[data-harnais="ancien"]');
  await ancien.waitFor({ timeout: 15000 });
  const { harnais } = await page.evaluate(({ port, jeton }) => new Promise((ok) => {
    const w = new WebSocket(`ws://127.0.0.1:${port}/?jeton=${jeton}`);
    w.onopen = () => w.send(JSON.stringify({ id: 1, method: "service.etat", params: {} }));
    w.onmessage = (m) => { const r = JSON.parse(m.data); if (r.id === 1) { w.close(); ok(r.result); } };
  }), { port: PORT, jeton });
  check((await ancien.innerText()).includes("2.1.100") && (await ancien.innerText()).includes(harnais[0].minimum), `trop ancien : les deux numéros se lisent (${await ancien.innerText()})`);
  repond(`echo "${harnais[0].minimum} (Claude Code)"`);
  await page.locator("[data-harnais]").waitFor({ state: "detached", timeout: 15000 });
  check(true, "mis à jour, le bandeau part seul, sans rien redémarrer");
  const vides = { planning: /Launch an agent/, graphe: /Launch one/, projets: /Add the folder/ };
  for (const [nom, quoi] of Object.entries(vides)) {
    await page.locator(`[data-page="${nom}"]`).click();
    const ligne = page.locator(`[data-surface="${nom}"] .v2-vide`);
    await ligne.waitFor();
    check(quoi.test(await ligne.innerText()), `premier lancement, ${nom} : dit quoi faire`);
  }

  // Une saisie en cours et une page déjà lue traversent la coupure ; `temoin` prouve qu'on n'a pas rechargé.
  await page.evaluate(() => (window.temoin = 1));
  await page.locator('[data-action="ajouter-projet"]').click();
  await page.locator(".v2-ajouter input").fill("/un/dossier");
  await arreter();
  const bandeau = page.locator("[data-coupure]");
  await bandeau.waitFor();
  check(/^Berlioz stopped answering at \d\d:\d\d\. Reconnecting…$/.test(await bandeau.innerText()) && (await page.locator("[data-fige]").count()) === 1, "service arrêté : une phrase, et l'écran marqué figé");
  check((await page.locator(".v2-ajouter input").inputValue()) === "/un/dossier" && (await page.locator('[data-surface="projets"] .v2-vide').innerText()).startsWith("No projects"), "ce qui était affiché reste, la saisie aussi");
  await page.locator('[data-page="reglages"]').click();
  await page.locator('[data-onglet="automatisations"]').click();
  check(/once Berlioz is back/.test(await page.locator('[data-surface="reglages"]').innerText()), "un écran jamais lu le dit, au lieu de rester vide");
  await demarrer();
  await bandeau.waitFor({ state: "detached", timeout: 15000 });
  await page.getByText("None yet.").waitFor();
  check((await page.locator("[data-fige]").count()) === 0 && (await page.evaluate(() => window.temoin)) === 1, "il revient : la fenêtre se rebranche et lit l'écran, sans recharger");

  await arreter();
  fs.rmSync(path.join(dossier, "service.json"));
  await demarrer();
  await page.locator('[data-coupure="refuse"]').waitFor({ timeout: 15000 });
  check(/open Berlioz again/.test(await bandeau.innerText()), "revenu avec un autre jeton : elle dit de rouvrir Berlioz");

  // La même chose dans la page que l'utilisateur ouvre : construite, et servie par le service.
  const servie = `http://127.0.0.1:${PORT}/`;
  const motif = (selecteur, attribut) => page.locator(selecteur).getAttribute(attribut, { timeout: 10000 });
  await page.goto(`${servie}?port=${PORT}&jeton=rien`);
  await ecran.waitFor();
  check((await motif('[data-surface="injoignable"]', "data-motif")) === "refuse", `page servie, mauvais jeton : elle dit qu'il la refuse (${await ecran.locator("h1").innerText()})`);
  await page.goto(`${servie}?port=${PORT}`);
  await ecran.waitFor();
  check((await motif('[data-surface="injoignable"]', "data-motif")) === "sans-jeton", `page servie, sans jeton : elle le dit (${await ecran.locator("h1").innerText()})`);
  const neuf = JSON.parse(fs.readFileSync(path.join(dossier, "service.json"), "utf8")).jeton;
  await page.goto(`${servie}?port=${PORT}&jeton=${neuf}`);
  await page.locator('[data-surface="accueil"]').waitFor();
  await arreter();
  await bandeau.waitFor();
  // Le temps qu'un essai échoue : avant, elle dit seulement que Berlioz s'est tu.
  await page.waitForTimeout(3000);
  check((await motif("[data-coupure]", "data-coupure")) === "absent" && /Reconnecting/.test(await bandeau.innerText()), "page servie, service arrêté : elle attend son retour");
  fs.rmSync(path.join(dossier, "service.json"));
  await demarrer();
  await page.waitForTimeout(6000);
  check((await motif("[data-coupure]", "data-coupure")) === "refuse" && /open Berlioz again/.test(await bandeau.innerText()), `page servie, revenu avec un autre jeton : elle dit de rouvrir Berlioz (${await bandeau.innerText()})`);
} finally {
  await s.close();
  await arreter();
}
done();
