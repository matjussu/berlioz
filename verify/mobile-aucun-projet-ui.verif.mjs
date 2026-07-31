// Vecteur MOBILE "AUCUN PROJET" NE CACHE PLUS L'ECRAN AGENTS.
//
// Trou terrain (recette 5G 23/07) : quand aucun projet n'est configure, la
// coquille rendait un cul-de-sac - un titre nu "Aucun projet", AUCUN bouton,
// aucun acces aux agents. Le telephone se retrouvait bloque. L'ecran agents
// etait pourtant atteignable (branche vueAgents), mais le seul geste qui l'ouvre
// (le bouton Agents) vivait dans la liste des projets, laquelle n'etait pas
// rendue quand la liste etait vide.
//
// Falsification de ce lot : PAR REJEU SUR LE CODE FAUTIF (git stash de la
// coquille -> A1/A2 rougissent), pas par levier - la coquille est une page
// statique servie, ROSTER_SABOTAGE n'y penetre pas, et le rejeu sur le vrai
// defaut est plus fort qu'un sabotage synthetique.
//
// Le serveur mobile est cable comme en PROD (listerProjets reel sur un
// workspace VIDE), l'appairage est un VRAI appairage, la garde 401 est
// re-mesuree avant lui.
//
// Usage : node verify/mobile-aucun-projet-ui.verif.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  launchPage,
  makeCheck,
  freePort,
} from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-mobile-aucun-projet-"));

const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));
const { listProjects } = await import(path.join(RACINE, "sidecar/src/projects/model.mjs"));
const { buildDigest } = await import(path.join(RACINE, "sidecar/src/projects/aggregate.mjs"));
const { ouvrirAppairage, appairer } = await import(
  path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
);

// AUCUN projet cree - c'est tout l'objet de ce vecteur.

const port = await freePort(4591);
let srv = null;
let s = null;
try {
  srv = creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => listProjects(WS),
    digest: (slug) => buildDigest(WS, slug, { withGit: false }),
    etatAgents: () => [],
    sentinelleUrl: null,
  });
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  const BASE = `http://127.0.0.1:${port}`;

  // ---------- A0 : la garde 401 est INTACTE avant appairage ----------
  const sans = await fetch(`${BASE}/api/projets`);
  check(sans.status === 401, `A0: sans appairage, les donnees repondent 401 (recu ${sans.status})`);

  const { code } = ouvrirAppairage(WS);
  const r = appairer(WS, { code, appareil: { nom: "telephone de vecteur" } });
  check(r.ok === true, "A0: l'appairage reel aboutit (decor par le moteur)");

  s = await launchPage({ device: "mobile", initStorage: { roster_jeton: r.jeton } });
  await s.page.goto(BASE, { waitUntil: "networkidle" });

  // ---------- A1 : l'ecran vide est NAVIGABLE, pas un cul-de-sac ----------
  // Sur la coquille fautive (titre nu "Aucun projet"), #ouvrir-agents n'existe
  // pas -> ce controle rougit de facon attribuable, pas en timeout d'outil.
  const boutonAgents = await s.page
    .waitForSelector("#ouvrir-agents", { timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  check(boutonAgents, "A1: aucun projet -> l'ecran porte le bouton Agents (chemin d'action), pas un cul-de-sac");
  const texteVide = await s.page.evaluate(() => document.body.innerText);
  check(
    /aucun projet configur/i.test(texteVide) && /agents restent accessibles/i.test(texteVide),
    "A1: etat vide HONNETE - un message qui dit quoi faire, pas un titre nu"
  );
  check(
    /Projets/.test(texteVide) && !/Lecture du tableau/.test(texteVide),
    "A1: c'est bien la liste (vide) avec son titre, pas un projet ouvert d'office"
  );
  await s.page.screenshot({ path: "verify/captures/mobile-aucun-projet.png" });

  // ---------- A2 : le clic Agents OUVRE REELLEMENT l'ecran agents ----------
  await s.page.click("#ouvrir-agents");
  const agentsOuvert = await s.page
    .waitForFunction(
      () => document.querySelector(".entete__projet")?.textContent === "Agents",
      { timeout: 15_000 }
    )
    .then(() => true)
    .catch(() => false);
  check(agentsOuvert, "A2: le bouton Agents ouvre REELLEMENT l'ecran agents (atteignable sans projet)");
  const ecran = await s.page.evaluate(() => document.body.innerText);
  check(/lecture seule/i.test(ecran), "A2: l'ecran agents montre l'etat reel (lecture seule, pas de droit d'agir)");
  await s.page.screenshot({ path: "verify/captures/mobile-agents-sans-projet.png" });

  // ---------- A3 : retour a la liste (vide) navigable ----------
  await s.page.click("#retour");
  const revenu = await s.page
    .waitForFunction(
      () => document.querySelector(".entete__projet")?.textContent === "Projets",
      { timeout: 15_000 }
    )
    .then(() => true)
    .catch(() => false);
  check(revenu, "A3: le retour ramene a la liste (vide) - navigation dans les deux sens");

  check(s.consoleErrors.length === 0, `A4: 0 erreur console (${s.consoleErrors.join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srv) await new Promise((r) => srv.close(r));
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
