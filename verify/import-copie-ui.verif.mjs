// Vecteur IMPORT MODE COPIE PAR LE GESTE HUMAIN.
//
// `test-import-copie-home.mjs` prouve que le moteur ecrit. Ca ne prouve pas
// qu'un utilisateur peut declencher l'import : c'est la lecon repetee du
// 21/07, "prouve jusqu'au moteur" n'est pas "atteignable par l'utilisateur".
// Ici on part de l'ecran et on ne touche jamais au RPC : premier lancement ->
// "ou importer un dossier d'agent existant" -> saisie du chemin -> Analyser ->
// nom de l'agent -> Importer. Puis on regarde le DISQUE.
//
// L'espace de travail est un dossier temporaire DANS LE HOME :
//   - dans le HOME, parce que c'est la condition de production, la seule ou
//     le garde d'ecriture est reellement exerce ;
//   - temporaire, parce qu'un harnais ne touche pas l'etat de l'utilisateur -
//     le vrai ~/AgentDesk n'est ni lu ni ecrit ici.
//
// PORTEE HONNETE : le selecteur de dossier natif n'existe pas en mode
// navigateur (le bouton "Parcourir…" est masque hors fenetre Tauri). Ce
// vecteur saisit donc le chemin au clavier, exactement comme un utilisateur
// qui colle un chemin. Le bouton natif a ete exerce a la main le 21/07 en
// fenetre reelle ; il n'est pas couvert ici et ne doit pas etre affirme.
//
// Usage : node verify/import-copie-ui.verif.mjs
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
} from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

const { check, done } = makeCheck();
const HOME = os.homedir();
const RACINE = fs.mkdtempSync(path.join(HOME, ".roster-verif-import-"));
const WS = path.join(RACINE, "AgentDesk");
const SRC = path.join(RACINE, "setup-source");
const SLUG = "agent-importe";

// Source realiste : un setup qui porte un CLAUDE.md, donc le cas NORMAL -
// celui, precisement, qui echouait.
fs.mkdirSync(path.join(SRC, ".claude", "skills"), { recursive: true });
fs.writeFileSync(path.join(SRC, "CLAUDE.md"), "# Agent source\n\nUn agent de test.\n");
fs.writeFileSync(path.join(SRC, ".claude", "skills", "exemple.md"), "# skill\n");

fs.mkdirSync("verify/captures", { recursive: true });

// dev-bridge : kill par PORT (jamais pkill -f, qui matche son propre shell)
try {
  execSync("fuser -k 8790/tcp 2>/dev/null");
} catch {
  /* port libre */
}
const bridge = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
  stdio: ["ignore", "pipe", "inherit"],
  // Le superviseur lit ROSTER_WORKSPACE : l'import ecrira donc dans le
  // dossier temporaire, jamais dans le vrai espace de travail de Matteo.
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

const srv = await startPreview({
  command: "./node_modules/.bin/vite --port {port} --strictPort",
});
const s = await launchPage({ device: "desktop" });

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () =>
    document.querySelector('[data-surface="barre-haute"]') !== null
  );

  // ---------- U0 : l'espace est VIDE, donc l'ecran de premier lancement ----------
  // Sans ce point de depart, on ne saurait pas si l'import a cree l'agent ou
  // s'il etait deja la. Une preuve doit partir d'un etat connu.
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("créez votre premier agent"),
    { timeout: 30_000 }
  );
  check(
    !fs.existsSync(path.join(WS, "agents", SLUG)),
    "U0: l'agent n'existe pas encore sur le disque (etat de depart connu)"
  );

  // ---------- U1 : le geste existe et mene quelque part ----------
  await s.page.click("button:has-text(\"ou importer un dossier d'agent existant\")");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("importer un dossier d'agent existant"),
    { timeout: 10_000 }
  );
  check(true, "U1: l'ecran d'import s'ouvre depuis le premier lancement");

  // ---------- U2 : saisie du chemin et analyse (aucune ecriture) ----------
  const champChemin = s.page.locator("input[placeholder='/home/vous/mon-agent']");
  await champChemin.fill(SRC);
  await s.page.click("button:has-text('Analyser')");
  await s.page.waitForFunction(
    () => !document.body.innerText.toLowerCase().includes("aucun setup claude code détecté"),
    { timeout: 20_000 }
  );
  await settle(s.page, { extraMs: 300 });
  check(
    await s.page.locator("button:has-text('Importer')").isVisible(),
    "U2: l'analyse aboutit et le bouton Importer apparait"
  );
  await s.page.screenshot({ path: "verify/captures/import-analyse.png" });

  // ---------- U3 : nommer puis importer ----------
  // Le bouton reste desactive tant que l'agent n'a pas de nom : on exerce ce
  // que l'ecran demande, pas ce qui nous arrangerait.
  const champs = s.page.locator("input");
  await champs.nth((await champs.count()) - 1).fill(SLUG);
  const boutonImporter = s.page.locator("button:has-text('Importer')").last();
  check(await boutonImporter.isEnabled(), "U3: le bouton Importer devient actif une fois l'agent nomme");
  await boutonImporter.click();

  // ---------- U4 : le disque, seul juge ----------
  const agentDir = path.join(WS, "agents", SLUG);
  const attendu = path.join(agentDir, "agent.json");
  const t0 = Date.now();
  while (!fs.existsSync(attendu) && Date.now() - t0 < 20_000) {
    await s.page.waitForTimeout(250);
  }
  check(fs.existsSync(attendu), "U4: agent.json est ECRIT sur le disque (le defaut du 21/07)");
  check(
    fs.existsSync(path.join(agentDir, "CLAUDE.md")),
    "U4: le CLAUDE.md de la source est copie chez l'agent"
  );
  check(
    fs.existsSync(path.join(agentDir, ".claude", "skills", "exemple.md")),
    "U4: les skills sont copies"
  );

  // ---------- U5 : l'ecran ne montre AUCUNE erreur ----------
  // Le defaut du 21/07 se voyait ici, en toutes lettres : "ecriture refusee".
  const texte = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    !/écriture refusée|ecriture refusee|import refusé/i.test(texte),
    "U5: aucune erreur d'ecriture refusee affichee a l'utilisateur"
  );
  await settle(s.page, { extraMs: 400 });
  await s.page.screenshot({ path: "verify/captures/import-abouti.png" });

  // ---------- U6 : la source n'a pas bouge ----------
  check(
    fs.readFileSync(path.join(SRC, "CLAUDE.md"), "utf8").startsWith("# Agent source"),
    "U6: le dossier source est intact"
  );

  check(
    s.consoleErrors.length === 0,
    `U7: 0 erreur console (${s.consoleErrors.join(" | ")})`
  );
} finally {
  await s.close();
  srv.stop();
  bridge.kill();
  // Rien ne reste dans le HOME de Matteo.
  fs.rmSync(RACINE, { recursive: true, force: true });
}

done();
