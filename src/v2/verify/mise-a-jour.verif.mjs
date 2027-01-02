// Berlioz mis à jour pendant que la fenêtre est ouverte : la page se recharge une fois, sans rien perdre. Contre
// le vrai service, posé comme une installation dans un dossier jetable, qui sert lui-même la page construite ici.
// Aucun Claude Code : un programme d'essai prend sa place. `pnpm --dir service install` d'abord.
// Falsifications : BERLIOZ_SABOTAGE=sans-rechargement (la page ne se recharge plus), saisie (un texte commencé ne la retient plus).
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const sabotage = process.env.BERLIOZ_SABOTAGE;
const PORT = 8797;
const DEPOT = fileURLToPath(new URL("../../..", import.meta.url));
const racine = fs.mkdtempSync(path.join(os.tmpdir(), "ecrans-version-"));
const dossier = path.join(racine, "berlioz");
const app = path.join(racine, "app");
const recu = path.join(racine, "recu.txt");
const dors = (ms) => new Promise((r) => setTimeout(r, ms));

let service = null;
// Réussi, raté ou interrompu : ni service ni dossier derrière soi.
process.on("exit", () => {
  service?.kill("SIGKILL");
  fs.rmSync(racine, { recursive: true, force: true });
});
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => process.exit(1));

// L'agent d'essai : il dit qu'il a démarré, garde ce qu'on lui tape et le réaffiche.
const faux = path.join(racine, "claude");
const signal = path.join(app, "service", "bin", "berlioz-signal.cjs");
fs.writeFileSync(faux, `#!${process.execPath}
if (process.argv.includes("--version")) { console.log("2.1.400 (essai)"); process.exit(0); }
process.stdin.setRawMode?.(true);
process.stdout.write("> ");
require("node:child_process").spawn(process.execPath, [${JSON.stringify(signal)}], { stdio: ["pipe", "ignore", "ignore"] }).stdin.end(JSON.stringify({ session_id: "essai", hook_event_name: "SessionStart", source: "startup" }));
process.stdin.on("data", (d) => { require("node:fs").appendFileSync(${JSON.stringify(recu)}, d); process.stdout.write(d); });
`, { mode: 0o755 });

execFileSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--outDir", path.join(racine, "page"), "--emptyOutDir", "--logLevel", "warn"], { cwd: DEPOT, stdio: "inherit" });
for (const f of ["bin", "src", "package.json"]) fs.cpSync(path.join(DEPOT, "service", f), path.join(app, "service", f), { recursive: true });
fs.symlinkSync(path.join(DEPOT, "service", "node_modules"), path.join(app, "service", "node_modules"));

/** Ce que fait une installation : arrêter, remplacer la page et la version, relancer. */
async function installer(commit) {
  if (service) {
    service.removeAllListeners("exit");
    await new Promise((ok) => (service.once("exit", ok), service.kill("SIGTERM")));
  }
  const html = fs.readFileSync(path.join(racine, "page", "v2.html"), "utf8");
  fs.cpSync(path.join(racine, "page"), path.join(app, "fenetre"), { recursive: true });
  fs.writeFileSync(path.join(app, "fenetre", "v2.html"), html.replace("<head>", `<head><meta name="essai" content="${commit}">`));
  fs.writeFileSync(path.join(app, "version"), `version=0.1.0\ncommit=${commit}\n`);
  await new Promise((ok, non) => {
    service = spawn(process.execPath, [path.join(app, "service", "bin", "berlioz-service.mjs")], {
      env: { PATH: process.env.PATH, HOME: racine, BERLIOZ_DOSSIER: dossier, BERLIOZ_PORT: String(PORT), BERLIOZ_CLAUDE: faux, BERLIOZ_FENETRE: path.join(app, "fenetre") },
    });
    service.once("exit", (code) => non(new Error(`le service s'est arrêté (${code})`)));
    service.stdout.on("data", (d) => /ws:\/\//.test(d) && ok());
  });
}

await installer("un");
const { jeton } = JSON.parse(fs.readFileSync(path.join(dossier, "service.json"), "utf8"));
function demander(method, params = {}) {
  return new Promise((ok, non) => {
    const w = new WebSocket(`ws://127.0.0.1:${PORT}/?jeton=${jeton}`);
    w.onerror = non;
    w.onopen = () => w.send(JSON.stringify({ id: 1, method, params }));
    w.onmessage = (m) => { const r = JSON.parse(m.data); if (r.id === 1) { w.close(); r.ok ? ok(r.result) : non(new Error(r.error)); } };
  });
}
const { nom } = await demander("agent.ouvrir", { type: "persistant", nom_affiche: "scout" });

const s = await launchPage({ device: "desktop" });
const { page } = s;
let chargements = 0;
page.on("load", () => (chargements += 1));
let coupes = 0;
if (sabotage === "sans-rechargement") await page.route("**/assets/*.js", async (r) => {
  const rep = await r.fetch();
  const js = await rep.text();
  const suite = js.replaceAll("window.location.reload()", "void 0");
  if (suite !== js) coupes += 1;
  await r.fulfill({ response: rep, body: suite });
});
// Une alerte que la page seule connaît : le service ne la redit pas.
let prise = null;
await page.routeWebSocket(/127\.0\.0\.1/, (ws) => { ws.connectToServer(); prise = ws; });

const servie = () => page.evaluate(() => document.querySelector('meta[name="essai"]').content);
const rechargee = (commit) => page.waitForFunction((c) => document.querySelector('meta[name="essai"]')?.content === c, commit, { timeout: 15000 }).then(() => true, () => false);
const rebranchee = async () => {
  await page.locator("[data-coupure]").waitFor({ timeout: 10000 }).catch(() => {});
  await page.locator("[data-coupure]").waitFor({ state: "detached", timeout: 15000 });
};
const fiche = page.locator(`[data-fiche="${nom}"]`);
const onglet = () => fiche.locator('[role="tab"][aria-selected="true"]').textContent();
const alerte = page.locator('[data-alerte="message-non-remis"]');
const lignes = page.locator(`[data-fiche="${nom}"] .xterm-rows`);

try {
  await page.goto(`http://127.0.0.1:${PORT}/?port=${PORT}&jeton=${jeton}`);
  await page.locator(`[data-agent="${nom}"] > button`).click();
  await fiche.getByRole("tab", { name: "Messages" }).click();
  check((await servie()) === "un" && chargements === 1, "la page de départ est celle de la première version");

  const relance = installer("un");
  await rebranchee();
  await relance;
  await dors(4000);
  check(chargements === 1, "même version, service relancé : la page ne se recharge pas");

  // Un texte commencé la retient, même quand le champ n'a plus le focus.
  // La fiche ouverte couvre les notes dans une fenêtre de cette largeur.
  await page.locator('[data-action="nouvelle-note"]').dispatchEvent("click");
  const champ = page.getByLabel("Text of the note");
  await champ.fill("acheter du pain");
  if (sabotage === "saisie") await champ.evaluate((c) => c.setAttribute("data-garde", ""));
  await champ.evaluate((c) => c.blur());
  let maj = installer("deux");
  await rebranchee();
  await maj;
  await dors(5000);
  const retenue = (await servie()) === "un" && chargements === 1 && (await champ.inputValue()) === "acheter du pain";
  check(retenue, "mise à jour pendant une note : la page attend, le texte est là");
  if (retenue) {
    prise.send(JSON.stringify({ event: "alerte", params: { type: "message-non-remis", agent: { nom } } }));
    await alerte.waitFor({ timeout: 3000 });
    await champ.press("Enter");
  }
  const neuve = await rechargee("deux");
  check(neuve, `la note envoyée, la page ouverte est la nouvelle${coupes ? " (rechargement retiré de la page)" : ""}`);
  await fiche.waitFor();
  check((await onglet()) === "Messages", `la fiche se rouvre sur le même agent et le même onglet (${await onglet()})`);
  check((await page.getByText("acheter du pain").count()) === 1, "la note est enregistrée");
  check((await alerte.count()) === 1, "l'alerte que la page seule connaissait est encore là");
  await dors(5000);
  check(chargements === 2, `une seule fois (${chargements - 1})`);

  // Ce qu'on tape dans un terminal pendant la mise à jour arrive entier, et s'affiche après le rechargement.
  await fiche.getByRole("tab", { name: "Terminal" }).click();
  await lignes.waitFor();
  maj = installer("trois");
  await rebranchee();
  await maj;
  await page.locator(`[data-fiche="${nom}"] .xterm-helper-textarea`).focus();
  await dors(600);
  fs.writeFileSync(recu, "");
  const phrase = "une phrase assez longue pour durer plus que le delai";
  await page.keyboard.type(phrase, { delay: 90 });
  check((await servie()) === "deux", "pendant la frappe, la page ne se recharge pas");
  check(await rechargee("trois"), "la frappe finie, elle se recharge");
  await lignes.getByText("plus que le delai").waitFor({ timeout: 8000 }).catch(() => {});
  check(fs.readFileSync(recu, "utf8") === phrase, `l'agent a tout reçu (${fs.readFileSync(recu, "utf8")})`);
  check((await lignes.innerText()).replace(/\s+/g, " ").includes(phrase), "et le terminal le montre encore");
  await page.keyboard.type(" et la suite", { delay: 20 });
  await dors(500);
  check(fs.readFileSync(recu, "utf8") === `${phrase} et la suite`, "le terminal a repris le clavier");

  // La fiche d'un agent éteint n'est pas fermée par le rechargement.
  await demander("agent.eteindre", { nom });
  maj = installer("quatre");
  await rebranchee();
  await maj;
  check((await rechargee("quatre")) && (await fiche.waitFor({ timeout: 5000 }).then(() => true, () => false)), "agent éteint : sa fiche se rouvre aussi");
  await dors(4000);
  check(chargements === 4, `quatre versions, trois rechargements (${chargements - 1})`);
  check(s.consoleErrors.filter((e) => !/WebSocket|ERR_CONNECTION_REFUSED|Content Security Policy/.test(String(e))).length === 0, "aucune autre erreur dans la console");
} finally {
  await s.close();
  service?.removeAllListeners("exit");
}
done();
