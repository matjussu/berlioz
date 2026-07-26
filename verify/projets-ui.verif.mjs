// Vecteur PROJETS PAR LES VRAIS GESTES - creation, ADOPTION, assets,
// decisions, et l'etiquette "importee" qui ne se perd pas.
//
// Registre 21/07 : "Creation d'un projet : AUCUN geste dans l'interface"
// (4e cas du motif moteur-complet-injoignable). Ce vecteur ferme la ligne
// par l'ecran : tout part du clic, tout se verifie sur le DISQUE du moteur.
//
// L'ADOPTION est prouvee sur un VRAI depot git : cree en decor avec un
// commit anterieur, lie au projet par le formulaire, et l'activite git
// apparait au tableau de bord sans autre geste.
//
// L'exigence de rejeu (Jarvis, go du 22/07) est mesuree : l'etiquette
// "importee" survit au redemarrage du moteur + suppression du cache digest
// + regeneration - c'est la que les etiquettes meurent en silence.
//
// Usage : node verify/projets-ui.verif.mjs
// Falsification : ROSTER_SABOTAGE=import-etiquette-perdue
//   -> les controles de provenance rougissent (disque ET ecran).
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
import { ongletHaut } from "./portes.mjs";

const { check, done } = makeCheck();
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-projets-ui-"));
// Le depot de decor vit sous le VRAI HOME et sera saisi en forme TILDE :
// c'est la saisie humaine qui a casse la recette du 22/07 (lien mort en
// silence). Dossier jetable, nettoye au finally.
const REPO = fs.mkdtempSync(path.join(os.homedir(), ".roster-verif-repo-"));
const REPO_TILDE = "~/" + path.relative(os.homedir(), REPO);
const SLUG = "mon-projet";
const DIR = path.join(WS, "projects", SLUG);

// Captures d'un run sabote : hors depot, jamais a la place des nominales.
const CAPTURES = process.env.ROSTER_SABOTAGE
  ? fs.mkdtempSync(path.join(os.tmpdir(), "roster-projets-captures-sabotage-"))
  : "verify/captures";
fs.mkdirSync(CAPTURES, { recursive: true });

// Decor : un VRAI depot d'avant Roster, avec un commit reconnaissable.
execSync(
  `git init -q && git -c user.email=t@t -c user.name=Test add -A && ` +
    `git -c user.email=t@t -c user.name=Test commit -q --allow-empty -m "premier commit avant roster"`,
  { cwd: REPO }
);

// Un fichier d'avant Roster a importer, et un livrable natif.
const VIEUX = path.join(REPO, "maquette-2025.txt");
fs.writeFileSync(VIEUX, "maquette d'avant Roster\n");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "roster-projets-natif-"));
const NATIF = path.join(TMP, "rapport-du-jour.txt");
fs.writeFileSync(NATIF, "livrable natif\n");

const lireAssets = () => {
  const p = path.join(DIR, "assets.jsonl");
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
};
const lireDecisions = () => {
  const p = path.join(DIR, "decisions.jsonl");
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
};

try {
  execSync("fuser -k 8790/tcp 2>/dev/null");
} catch {
  /* port libre */
}

function spawnBridge() {
  return spawn("node", ["sidecar/src/dev-bridge.mjs"], {
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, ROSTER_WORKSPACE: WS },
  });
}
function attendreDemarrage(b) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("dev-bridge timeout")), 10_000);
    b.stdout.on("data", (d) => {
      if (String(d).includes("ws://")) {
        clearTimeout(t);
        resolve();
      }
    });
  });
}

let bridge = spawnBridge();
let srv = null;
let s = null;
try {
  await attendreDemarrage(bridge);
  srv = await startPreview({
    command: "./node_modules/.bin/vite --port {port} --strictPort",
  });
  s = await launchPage({ device: "desktop" });
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);

  // ---------- P0 : la porte existe SANS aucun projet ----------
  // La liste des projets et sa porte de creation vivent dans l'onglet PROJETS
  // depuis la refonte du 26/07 : elles etaient dans la colonne laterale, au
  // milieu des agents, avec lesquels elles n'avaient aucun rapport.
  await ongletHaut(s.page, "Projets");
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="projets"]') !== null,
    { timeout: 30_000 },
  );
  const vide = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    vide.includes("+ nouveau projet"),
    "P0: la porte de creation existe avec ZERO projet (la ligne du registre)"
  );

  // ---------- P1 : creer = ADOPTER, avec un vrai depot lie ----------
  await s.page.click("button:has-text('+ Nouveau projet')");
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("nouveau projet"), {
    timeout: 10_000,
  });
  await s.page.fill("input[aria-label='Slug du projet']", SLUG);
  await s.page.fill("input[aria-label='Nom du projet']", "Mon Projet");
  // La forme TILDE, celle qu'un humain tape (recette du 22/07).
  await s.page.fill("textarea[aria-label='Dépôts liés']", REPO_TILDE);
  await s.page.click("button:has-text('Créer le projet')");

  const t0 = Date.now();
  while (!fs.existsSync(path.join(DIR, "project.json")) && Date.now() - t0 < 15_000) {
    await s.page.waitForTimeout(200);
  }
  const pj = JSON.parse(fs.readFileSync(path.join(DIR, "project.json"), "utf8"));
  check(pj.slug === SLUG, "P1: le projet cree a l'ecran EXISTE sur le disque");
  check(
    Array.isArray(pj.repos) && pj.repos[0] === REPO,
    `P1: le chemin TILDE saisi est DEVELOPPE et le depot LIE (${pj.repos?.[0]})`
  );
  // Attente TRANSFORMEE en verdict : un timeout doit rougir CE controle,
  // pas crasher le vecteur (remarque de review du 22/07).
  const gitVisible = await s.page
    .waitForFunction(() => document.body.innerText.toLowerCase().includes("premier commit avant roster"), {
      timeout: 30_000,
    })
    .then(() => true)
    .catch(() => false);
  check(
    gitVisible,
    "P1: l'activite git d'AVANT Roster est lisible au tableau de bord sans autre geste"
  );

  // ---------- P2 : attacher un asset IMPORTE, et un natif ----------
  await s.page.fill("input[aria-label=\"Chemin de l'asset\"]", VIEUX);
  await s.page.fill("input[aria-label=\"Libellé de l'asset\"]", "maquette avant Roster");
  await s.page.check('input[aria-label="Asset importé d\'avant Berlioz"]');
  await s.page.click("button:text-is('Attacher')");
  const t1 = Date.now();
  while (!lireAssets().some((a) => a.label === "maquette avant Roster") && Date.now() - t1 < 15_000) {
    await s.page.waitForTimeout(200);
  }
  const importe = lireAssets().find((a) => a.label === "maquette avant Roster");
  check(importe?.provenance === "importee", "P2: l'asset importe porte l'etiquette sur le DISQUE");
  check(importe?.mode === "reference", "P2: fichier d'un depot lie REFERENCE, pas duplique");

  // Attendre que le rafraichissement du digest soit RENDU avant le geste
  // suivant : pendant la relecture, le tableau de bord se re-rend et un
  // formulaire rempli trop tot perd sa saisie.
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("maquette avant roster"),
    { timeout: 15_000 }
  );
  await s.page.fill("input[aria-label=\"Chemin de l'asset\"]", NATIF);
  await s.page.fill("input[aria-label=\"Libellé de l'asset\"]", "rapport du jour");
  await s.page.click("button:text-is('Attacher')");
  const t2 = Date.now();
  while (!lireAssets().some((a) => a.label === "rapport du jour") && Date.now() - t2 < 15_000) {
    await s.page.waitForTimeout(200);
  }
  const natif = lireAssets().find((a) => a.label === "rapport du jour");
  check(natif && natif.provenance === undefined, "P2: l'asset natif n'a PAS d'etiquette (absent = natif)");
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("rapport du jour"), {
    timeout: 15_000,
  });
  await settle(s.page, { extraMs: 400 });
  const ecranAssets = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    ecranAssets.includes("avant berlioz (importé)"),
    "P2: l'ecran GROUPE l'avant-Roster a part - il ne se fond pas dans le natif"
  );

  // ---------- P3 : decisions consignees, LISIBLES, jamais fondues ----------
  await s.page.fill("input[aria-label='Titre de la décision']", "framework choisi avant Roster");
  await s.page.check('input[aria-label="Décision importée d\'avant Berlioz"]');
  await s.page.click("button:text-is('Consigner')");
  const t3 = Date.now();
  while (lireDecisions().length < 1 && Date.now() - t3 < 15_000) {
    await s.page.waitForTimeout(200);
  }
  check(
    lireDecisions()[0]?.provenance === "importee",
    "P3: la decision importee porte l'etiquette sur le DISQUE"
  );
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("framework choisi avant roster"),
    { timeout: 15_000 }
  );
  await s.page.fill("input[aria-label='Titre de la décision']", "decision native du jour");
  await s.page.fill("input[aria-label='Justification de la décision']", "parce que mesure");
  await s.page.click("button:text-is('Consigner')");
  const t4 = Date.now();
  while (lireDecisions().length < 2 && Date.now() - t4 < 15_000) {
    await s.page.waitForTimeout(200);
  }
  await settle(s.page, { extraMs: 400 });
  const ecranDecisions = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    ecranDecisions.includes("framework choisi avant roster") &&
      ecranDecisions.includes("importée · avant berlioz"),
    "P3: la decision importee est VISIBLE, badge porte - plus d'ecrivain sans lecteur"
  );
  check(
    ecranDecisions.includes("decision native du jour"),
    "P3: la decision native est visible, sans badge"
  );
  // Non-fusion : la section Activite recente (decisions d'approbation du
  // hub) ne contient PAS les decisions de projet.
  const activite = await s.page.evaluate(() => {
    const el = [...document.querySelectorAll("div")].find((d) =>
      d.textContent?.startsWith("Activité récente")
    );
    return el?.textContent ?? "";
  });
  check(
    !activite.includes("framework choisi avant Roster"),
    "P3: les decisions de PROJET ne se fondent pas dans les decisions d'approbation"
  );
  await s.page.screenshot({ path: path.join(CAPTURES, "projet-adopte.png") });

  // ---------- P4 : L'ETIQUETTE SURVIT AU REJEU ----------
  // Redemarrage du moteur + cache digest supprime + rechargement de page :
  // le digest est REGENERE depuis les fichiers, et l'etiquette doit
  // revenir a l'ecran.
  bridge.kill();
  await new Promise((r) => bridge.on("exit", r));
  fs.rmSync(path.join(DIR, "digest.json"), { force: true });
  bridge = spawnBridge();
  await attendreDemarrage(bridge);
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  // Apres rechargement on revient sur l'ACCUEIL : la liste des projets vit
  // dans son onglet depuis la refonte du 26/07.
  await ongletHaut(s.page, "Projets");
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("mon projet"), {
    timeout: 30_000,
  });
  await s.page.click("[data-surface='projets'] button:has-text('Mon Projet')");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("décisions de projet"),
    { timeout: 30_000 }
  );
  await settle(s.page, { extraMs: 400 });
  const apresRejeu = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    apresRejeu.includes("avant berlioz (importé)") &&
      apresRejeu.includes("importée · avant berlioz"),
    "P4: l'etiquette importee SURVIT au redemarrage + regeneration du digest, jusqu'a l'ecran"
  );

  check(s.consoleErrors.length === 0, `P5: 0 erreur console (${s.consoleErrors.join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srv) srv.stop();
  bridge.kill();
  fs.rmSync(WS, { recursive: true, force: true });
  fs.rmSync(REPO, { recursive: true, force: true });
  fs.rmSync(TMP, { recursive: true, force: true });
}

done();
