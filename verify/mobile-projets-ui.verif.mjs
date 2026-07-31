// Vecteur NAVIGATION MOBILE MULTI-PROJETS.
//
// Registre 21/07 : la coquille faisait projets[0] - toujours le premier,
// aucune liste, aucun retour. Avec un seul projet le comportement paraissait
// naturel ; avec deux, le second etait purement INATTEIGNABLE du telephone.
// Le cas unique masque le manque : ce vecteur travaille donc sur DEUX
// projets, jamais un seul.
//
// Falsification de ce lot : PAR REJEU SUR LE CODE FAUTIF (git stash de la
// coquille, le vecteur doit rougir sur M1/M2), pas par levier - la coquille
// est une page statique servie, ROSTER_SABOTAGE n'y penetre pas, et le
// rejeu sur le vrai defaut est plus fort qu'un sabotage synthetique.
//
// Le serveur mobile est cable comme en PROD (listerProjets/digest reels sur
// le workspace), l'appairage est un VRAI appairage (jeton issu du moteur),
// et la garde 401 est re-mesuree avant lui.
//
// Usage : node verify/mobile-projets-ui.verif.mjs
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

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-mobile-projets-"));

const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));
const { ensureProject, listProjects } = await import(
  path.join(RACINE, "sidecar/src/projects/model.mjs")
);
const { buildDigest } = await import(path.join(RACINE, "sidecar/src/projects/aggregate.mjs"));
const { ouvrirAppairage, appairer } = await import(
  path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
);

// DEUX projets - le second est celui que projets[0] rendait inatteignable.
ensureProject(WS, "projet-alpha", { name: "Projet Alpha" });
ensureProject(WS, "projet-beta", { name: "Projet Beta" });

const port = await freePort(4581);
let srv = null;
let s = null;
try {
  // Serveur mobile cable comme en prod (supervisor.mjs:598).
  srv = creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => listProjects(WS),
    digest: (slug) => buildDigest(WS, slug, { withGit: false }),
    etatAgents: () => [],
    sentinelleUrl: null,
  });
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  const BASE = `http://127.0.0.1:${port}`;

  // ---------- M0 : la garde 401 est INTACTE avant appairage ----------
  const sans = await fetch(`${BASE}/api/projets`);
  check(sans.status === 401, `M0: sans appairage, les donnees repondent 401 (recu ${sans.status})`);

  // Vrai appairage : code emis par le moteur, jeton range comme la page le
  // range elle-meme.
  const { code } = ouvrirAppairage(WS);
  const r = appairer(WS, { code, appareil: { nom: "telephone de vecteur" } });
  check(r.ok === true, "M0: l'appairage reel aboutit (decor par le moteur)");

  s = await launchPage({ device: "mobile", initStorage: { roster_jeton: r.jeton } });
  await s.page.goto(BASE, { waitUntil: "networkidle" });

  // ---------- N1 : LE NOM DU PRODUIT, dans le DOM ----------
  // Le renommage du 25/07 n'avait AUCUN temoin sur cette page : elle a porte
  // l'ancien nom pendant six jours sans qu'un seul controle rougisse. Ce
  // vecteur est l'un des deux seuls a avoir le DOM de la page servie sous la
  // main, donc c'est ici que l'assertion a sa place.
  const titre = await s.page.title();
  check(titre === "Berlioz", `N1: l'onglet porte le nom du produit (recu "${titre}")`);
  const entete = await s.page.evaluate(
    () => document.querySelector(".entete__source")?.textContent ?? ""
  );
  check(
    entete.includes("Berlioz"),
    `N1: l'en-tete nomme le produit (recu "${entete}")`
  );
  const ecranEntier = await s.page.evaluate(() => document.body.innerText);
  check(
    !/\bRoster\b/.test(ecranEntier) && !/\bRoster\b/.test(titre),
    "N1: plus aucune trace de l'ancien nom a l'ecran"
  );

  // ---------- N2 : LA CLE DE STOCKAGE EST UN CONTRAT, pas une variable ----------
  // La chaine attendue est ecrite ICI, en toutes lettres, et n'est PAS relue
  // de la page. C'est tout l'interet : si l'attendu venait de la page, les
  // deux moities pourraient etre renommees ensemble et ce controle resterait
  // vert - il se comparerait a lui-meme. Or un renommage silencieux de cette
  // cle deconnecte tous les telephones deja appaires, dont celui de Matteo,
  // sans qu'aucune autre alarme ne sonne (le reappairage n'est visible que
  // sur l'appareil).
  //
  // On lit la SOURCE SERVIE, pas le fichier du depot : ce qui compte est ce
  // que le telephone recoit.
  const source = await (await fetch(`${BASE}/`)).text();
  check(
    source.includes(`localStorage.getItem("roster_jeton")`),
    'N2: la page lit toujours la cle litterale "roster_jeton" (renommer = deconnecter les appareils appaires)'
  );

  // ---------- M1 : la LISTE, pas le premier d'office ----------
  // Attente en VERDICT : sur la coquille fautive (projets[0]), ce controle
  // doit rougir de facon attribuable, pas crasher en timeout d'outil.
  const listeAffichee = await s.page
    .waitForFunction(
      () =>
        document.body.innerText.toLowerCase().includes("projet alpha") &&
        document.body.innerText.toLowerCase().includes("projet beta"),
      { timeout: 15_000 }
    )
    .then(() => true)
    .catch(() => false);
  const liste = await s.page.evaluate(() => document.body.innerText);
  check(
    listeAffichee,
    "M1: les DEUX projets sont listes - plus de projets[0] silencieux"
  );
  check(
    !liste.includes("Lecture du tableau") && liste.includes("Projets"),
    "M1: c'est une liste avec un titre, pas un projet ouvert d'office"
  );
  await s.page.screenshot({ path: "verify/captures/mobile-liste-projets.png" });

  // ---------- M2 : LE geste du registre - ouvrir le SECOND ----------
  await s.page.click("button.liste-projets__item[data-slug='projet-beta']");
  const betaOuvert = await s.page
    .waitForFunction(
      () => document.querySelector(".entete__projet")?.textContent === "Projet Beta",
      { timeout: 15_000 }
    )
    .then(() => true)
    .catch(() => false);
  check(betaOuvert, "M2: le SECOND projet s'ouvre depuis le telephone (il etait inatteignable)");
  const ecranBeta = await s.page.evaluate(() => document.body.innerText);
  // Insensible a la casse : la charte compose ce badge en capitales, et un
  // controle qui depend de la casse mesure la feuille de style au lieu de la
  // propriete ("l'ecran dit qu'on ne peut pas agir").
  check(/lecture seule/i.test(ecranBeta), "M2: la pastille lecture seule est toujours la");
  await s.page.screenshot({ path: "verify/captures/mobile-projet-ouvert.png" });

  // ---------- M3 : retour a la liste ----------
  await s.page.click("#retour");
  const revenu = await s.page
    .waitForFunction(
      () =>
        document.body.innerText.toLowerCase().includes("projet alpha") &&
        document.body.innerText.toLowerCase().includes("projet beta"),
      { timeout: 15_000 }
    )
    .then(() => true)
    .catch(() => false);
  check(revenu, "M3: le retour ramene a la liste des projets");

  // ---------- M4 : l'etat ouvert ne survit pas a son referent ----------
  // Projet ouvert puis SUPPRIME du disque : au rafraichissement automatique
  // (15 s), la coquille doit retomber sur la liste, jamais rester sur un
  // souvenir. Attente BORNEE au-dela d'un cycle.
  await s.page.click("button.liste-projets__item[data-slug='projet-beta']");
  await s.page.waitForFunction(
    () => document.querySelector(".entete__projet")?.textContent === "Projet Beta",
    { timeout: 15_000 }
  );
  fs.rmSync(path.join(WS, "projects", "projet-beta"), { recursive: true, force: true });
  const retombe = await s.page
    .waitForFunction(
      () =>
        document.body.innerText.toLowerCase().includes("projet alpha") &&
        !document.body.innerText.toLowerCase().includes("projet beta"),
      { timeout: 20_000 }
    )
    .then(() => true)
    .catch(() => false);
  check(retombe, "M4: projet supprime -> retour a la liste au rafraichissement, pas un souvenir");

  check(s.consoleErrors.length === 0, `M5: 0 erreur console (${s.consoleErrors.join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srv) await new Promise((r) => srv.close(r));
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
