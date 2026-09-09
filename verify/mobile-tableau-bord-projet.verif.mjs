// Vecteur ECRAN PROJET MOBILE - lot 1 du tableau de bord (01/08).
//
// CE QUE CE VECTEUR CHARGE. L'ecran projet du telephone, cable comme en prod
// (digest reel sur un espace jetable, vrai appairage). Il ne charge PAS le
// planning, PAS la fiche d'ordre : d'autres vecteurs le font. Ce qu'il charge
// en revanche, et qu'aucun autre ne chargeait, c'est le RAPPORT entre les deux
// ecrans sur le meme ordre - C1 ci-dessous.
//
// LES QUATRE PROPRIETES, ET AUCUNE N'EST UNE PREFERENCE D'AFFICHAGE :
//
//   C  - le compte de `clos` est le meme que celui du planning. C'etait FAUX :
//        l'ecran projet lisait `o.status !== "done"` en direct quand le
//        planning passait par `etatOrdre`. Un ordre clos non livre se lisait
//        « ouverte » ici et « clos » a un ecran d'ecart.
//   T  - une liste qui coupe le DIT, sur la longueur non tronquee, et son
//        compteur reste sur le total vrai.
//   L  - ce que la reponse transporte et que l'ecran jetait est rendu :
//        decisions de PROJET (jamais fondues avec les approbations du hub) et
//        backlog des chantiers sans ordre.
//   M  - sections et bloc de fin viennent de la MEME source : une section qui
//        se remplit disparait du bloc, et reciproquement. Deux listes jumelles
//        divergeraient au premier ajout, chacune verte de son cote.
//
// FALSIFICATION : PAR REJEU SUR LE CODE FAUTIF, pas par levier. La page est
// servie statique, `ROSTER_SABOTAGE` n'y penetre pas (meme constat que
// mobile-projets-ui.verif.mjs). Le defaut de `clos` est reel et date : il
// vivait sur `main` a fd3b006. Procedure :
//
//   git stash push sidecar/src/mobile/public/index.html sidecar/src/mobile/public/style.css
//   node verify/mobile-tableau-bord-projet.verif.mjs   # DOIT rougir sur C1/C2/T/L/M
//   git stash pop
//
// TEMOINS POSITIFS, dans le meme run et le meme instrument - sans eux, « pas
// de mention de troncature » et « l'instrument ne sait pas lire l'ecran »
// rendent le meme resultat :
//   T3 : une liste NON tronquee ne doit porter AUCUN « et N autres ».
//   M3 : un projet dont tout est rempli ne doit porter AUCUN bloc de fin.
//
// Usage : node verify/mobile-tableau-bord-projet.verif.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  launchPage,
  makeCheck,
  freePort,
} from "../../.claude/verify-kit/harness.mjs";
import { garnir, ATTENDU } from "./decor-tableau-bord.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-tdb-projet-"));

const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));
const { ensureProject, listProjects } = await import(
  path.join(RACINE, "sidecar/src/projects/model.mjs")
);
const { buildDigest, tousLesOrdres } = await import(
  path.join(RACINE, "sidecar/src/projects/aggregate.mjs")
);
const { previewAsset } = await import(path.join(RACINE, "sidecar/src/projects/preview.mjs"));
const { ouvrirAppairage, appairer } = await import(
  path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
);

garnir(WS, ensureProject);

const port = await freePort(4611);
let srv = null;
let s = null;
try {
  srv = creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => listProjects(WS),
    digest: (slug) => buildDigest(WS, slug, { withGit: false }),
    // Branche comme en prod (supervisor.mjs:880). Sans lui `/api/planning`
    // repond 501, et C3 mesurerait l'absence de son propre cablage au lieu de
    // l'accord des deux ecrans.
    listerOrdres: () => tousLesOrdres(WS),
    // Branche comme en prod (supervisor.mjs:975). Sans lui, chaque vignette
    // recoit un 501 : le rendu tient, mais l'ecran se peuple d'erreurs console
    // qui accuseraient le produit a la place du cablage du vecteur.
    apercuAsset: (slug, chemin) => previewAsset(WS, slug, chemin),
    etatAgents: () => [{ slug: "dev", name: "Dev", color: "#888", status: "idle" }],
    sentinelleUrl: null,
  });
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  const BASE = `http://127.0.0.1:${port}`;

  // ---------- CONTROLE D'INSTRUMENT : le decor produit-il ce qu'on croit ----------
  // Sans lui, un digest vide rendrait TOUTES les assertions de troncature
  // vertes a vide, et le bloc de fin vert pour la mauvaise raison.
  const dPlein = buildDigest(WS, "plein", { withGit: false });
  check(
    dPlein.orders.length === ATTENDU.ordres,
    `D0: le decor produit bien ${ATTENDU.ordres} ordres (recu ${dPlein.orders.length})`
  );
  const ordClos = dPlein.orders.find((o) => o.order_id === "ord-clos");
  check(
    !!ordClos?.clos && ordClos.status !== "done",
    `D1: l'ordre temoin est CLOS et NON livre (clos=${!!ordClos?.clos}, status=${ordClos?.status})`
  );
  check(
    dPlein.chantiers.length === ATTENDU.chantiers &&
      dPlein.decisions.length === ATTENDU.decisions,
    `D2: le decor produit 7 chantiers et 6 decisions (recu ${dPlein.chantiers.length}/${dPlein.decisions.length})`
  );
  check(
    dPlein.approvals.recent.length === ATTENDU.approbationsRecentes,
    `D2c: le decor produit 1 approbation decidee (recu ${dPlein.approvals.recent.length})`
  );
  // D2d PORTE SUR LA FORME, ET PLUS SEULEMENT SUR LE COMPTE (reecrit le 10/09).
  //
  // Elle comptait par `Object.keys(...).length`, ce qui vaut la LONGUEUR sur un
  // tableau : elle serait restee VERTE pendant tout le passage de la map au
  // tableau, alors que cet ecran aurait rendu « 0 » et « 1 » comme libelles. Un
  // vert qui survit au defaut qu'il est cense voir ne mesure pas ce qu'on croit.
  // Le compte reste utile, mais il ne suffit pas : on exige aussi la forme.
  check(
    Array.isArray(dPlein.liens_affiches) &&
      dPlein.liens_affiches.length === ATTENDU.liens &&
      dPlein.liens_affiches.every((l) => typeof l?.label === "string" && "url" in l),
    `D2d: le digest transporte les ${ATTENDU.liens} liens EN TABLEAU {label,url} (recu ${
      Array.isArray(dPlein.liens_affiches) ? dPlein.liens_affiches.length : typeof dPlein.liens_affiches
    })`
  );
  check(
    dPlein.assets.length === ATTENDU.assets,
    `D2b: le decor produit 2 assets, SOUS le plafond de 4 (recu ${dPlein.assets.length})`
  );

  const { code } = ouvrirAppairage(WS);
  const r = appairer(WS, { code, appareil: { nom: "telephone de vecteur" } });
  check(r.ok === true, "D3: l'appairage reel aboutit");

  s = await launchPage({ device: "mobile", initStorage: { roster_jeton: r.jeton } });
  await s.page.goto(BASE, { waitUntil: "networkidle" });

  await s.page.click("button.liste-projets__item[data-slug='plein']");
  // ON ATTEND UN REPERE QUI EXISTE AUSSI SUR LE CODE FAUTIF (`.pouls`), jamais
  // une surface que le lot vient d'introduire. Attendre `[data-section]` ici
  // ferait EXPIRER la falsification au lieu de la faire rougir : le vecteur
  // s'arreterait avant d'avoir rien mesure, et un verdict incomplet ne nomme
  // aucun defaut. C'est le mode d'echec « le vecteur se suspend au lieu
  // d'echouer », deja rencontre le 31/07.
  await s.page.waitForFunction(() => document.querySelector(".pouls") !== null, {
    timeout: 15_000,
  });

  const lire = (sel) => s.page.$eval(sel, (e) => e.textContent.trim()).catch(() => null);

  // ---------- C : LE COMPTE DE `clos` ----------
  const pouls = await s.page.$$eval(".pouls__item", (n) => n.map((e) => e.textContent.trim()));
  const ouvertes = Number((pouls.find((t) => t.includes("ouvertes")) ?? "").match(/\d+/)?.[0]);
  const closAffiche = Number(
    (pouls.find((t) => t.endsWith("clos")) ?? "").match(/\d+/)?.[0]
  );
  // 3 ordres : un clos non livre, un livre, un ouvert. Seul le dernier est ouvert.
  check(
    ouvertes === 1,
    `C1: un ordre CLOS non livre ne compte plus comme ouvert (ouvertes=${ouvertes}, attendu 1)`
  );
  check(closAffiche === 1, `C2: le geste de cloture est compte, pas efface (clos=${closAffiche})`);

  // C3 : LES DEUX ECRANS DU MEME TELEPHONE S'ACCORDENT.
  // C'est la propriete qui manquait : chaque ecran pouvait etre juge seul et
  // aucun ne mesurait leur RAPPORT. On lit l'etat rendu par le planning pour
  // le meme ordre, et on exige qu'il dise « clos » lui aussi.
  await s.page.click("#retour");
  await s.page.waitForFunction(() => document.querySelector("#ouvrir-planning") !== null, {
    timeout: 10_000,
  });
  // ON MESURE L'ECRAN RENDU, pas la route. Interroger `/api/planning` aurait
  // compare deux fois la MEME donnee servie, sans jamais toucher au rendu -
  // or le defaut etait justement dans le rendu, pas dans la donnee. On ouvre
  // donc le planning par son geste et on lit ce qu'il affiche.
  await s.page.click("#ouvrir-planning");
  await s.page.waitForFunction(
    () => document.querySelector(".ligne-ordre[data-ordre='ord-clos']") !== null,
    { timeout: 15_000 }
  );
  const etatPlanning = await s.page.$eval(
    ".ligne-ordre[data-ordre='ord-clos']",
    (e) => e.getAttribute("data-statut")
  );
  // C3 COMPARE VRAIMENT LES DEUX ECRANS, et il a fallu le durcir pour ca.
  //
  // Premiere version : « le planning affiche clos ». Elle est restee VERTE au
  // rejeu sur le code fautif - normal, le planning n'a jamais eu le defaut.
  // Une assertion qui porte le nom d'une relation et ne mesure qu'un seul de
  // ses deux termes ne peut pas rougir sur l'ecart qu'elle annonce.
  //
  // Version tenue : le compteur « ouvertes » de l'ecran PROJET doit egaler le
  // nombre d'ordres que le PLANNING rend comme ni livres ni clos. Deux
  // surfaces, deux lectures, une egalite - et elle casse des que l'une des
  // deux change d'avis sur `clos`.
  const ouvertesSelonPlanning = await s.page.$$eval(".ligne-ordre[data-statut]", (n) =>
    n.filter((e) => !["done", "clos"].includes(e.getAttribute("data-statut"))).length
  );
  check(
    etatPlanning === "clos" && ouvertesSelonPlanning === ouvertes,
    `C3: les deux ecrans s'accordent sur ord-clos (planning=${etatPlanning}) et sur le compte ` +
      `d'ouvertes (planning=${ouvertesSelonPlanning}, projet=${ouvertes})`
  );

  // retour sur le projet plein pour la suite (le planning a son propre retour)
  await s.page.click("#retour");
  await s.page.waitForFunction(
    () => document.querySelector("button.liste-projets__item[data-slug='plein']") !== null,
    { timeout: 10_000 }
  );
  await s.page.click("button.liste-projets__item[data-slug='plein']");
  await s.page.waitForFunction(() => document.querySelector(".pouls") !== null, {
    timeout: 15_000,
  });

  // ---------- T : LES LISTES TRONQUEES LE DISENT ----------
  const resteBacklog = await s.page
    .$eval("[data-section='backlog'] .reste", (e) => e.getAttribute("data-reste"))
    .catch(() => null);
  check(
    resteBacklog === "1",
    `T1: 7 chantiers, 6 rendus -> « et 1 autre » (recu ${resteBacklog})`
  );
  const resteDecisions = await s.page
    .$eval("[data-section='decisions'] .reste", (e) => e.getAttribute("data-reste"))
    .catch(() => null);
  check(
    resteDecisions === "2",
    `T2: 6 decisions, 4 rendues -> « et 2 autres » (recu ${resteDecisions})`
  );
  // T3 - TEMOIN POSITIF : la section « Assets produits » tient sous son plafond
  // (2 pour 4), elle ne doit porter AUCUNE mention de coupe. Sans ce temoin,
  // un selecteur casse rendrait T1 et T2 rouges et on chercherait le defaut
  // dans le produit.
  //
  // Ce temoin visait « Prévu » au premier jet : il a rougi, et il avait raison
  // - `prevu` porte 9 entrees, il EST tronque. Un temoin qui se trompe de
  // cible mesure autre chose que ce qu'il annonce.
  const resteAssets = await s.page.$("[data-section='assets'] .reste");
  check(
    resteAssets === null,
    "T3 (temoin): une liste NON tronquee ne dit pas qu'elle tronque"
  );

  // ---------- L : CE QUI ETAIT JETE EST RENDU ----------
  const texteDecisions = await lire("[data-section='decisions']");
  check(
    (texteDecisions ?? "").includes("Decision de projet numero 6"),
    "L1: les decisions de PROJET sont rendues (decisions.jsonl)"
  );
  check(
    (texteDecisions ?? "").includes("le motif de la derniere"),
    "L2: le motif d'une decision est rendu quand il existe"
  );
  const texteBacklog = await lire("[data-section='backlog']");
  check(
    (texteBacklog ?? "").includes("Chantier numero 1"),
    "L3: le backlog des chantiers sans ordre est rendu"
  );
  // L4 : DEUX NATURES JAMAIS FONDUES. Le backlog ne doit pas emprunter la
  // ligne de « Prévu » - elle porte une pastille d'agent, et un chantier n'a
  // pas de destinataire. Le lui donner en inventerait un.
  // PRECONDITION EXIGEE : sans elle, « zero pastille » serait vrai parce que la
  // section n'existe pas, et l'assertion resterait verte sur un ecran qui
  // n'affiche aucun chantier. Une preuve portant sur zero element doit
  // echouer, pas passer.
  const backlogPresent = (await s.page.$("[data-section='backlog']")) !== null;
  const pastillesBacklog = await s.page.$$eval(
    "[data-section='backlog'] .point",
    (n) => n.length
  );
  check(
    backlogPresent && pastillesBacklog === 0,
    `L4: un chantier ne porte pas de pastille d'agent (section presente=${backlogPresent}, pastilles=${pastillesBacklog})`
  );
  // L5 : UN CHANTIER N'APPARAIT QU'UNE FOIS. `prevu` melange ordres en cours
  // ET chantiers sans ordre ; ajouter une section backlog sans partitionner
  // aurait affiche chaque chantier deux fois, et un lecteur qui voit deux fois
  // la meme chose compte deux choses.
  const occurrences = await s.page.evaluate(() => {
    const t = document.querySelector("main").innerText;
    return t.split("Chantier numero 1").length - 1;
  });
  check(
    occurrences === 1,
    `L5: un chantier n'est rendu qu'une fois sur l'ecran (recu ${occurrences})`
  );

  // ---------- X : LES LIENS EXTERNES ----------
  // PRECONDITION EXIGEE pour les assertions d'ABSENCE ci-dessous (X4, X5) :
  // « aucun mot d'etat » et « pas de doublon du depot » sont vrais a vide
  // quand la section n'existe pas. Une preuve portant sur zero element doit
  // echouer, pas passer - meme durcissement que L4.
  const liensPresents = (await s.page.$("[data-section='liens']")) !== null;
  const texteLiens = await lire("[data-section='liens']");
  check(
    (texteLiens ?? "").includes("Site en production"),
    "X1: une cle CONNUE est rendue avec son libelle, pas son slug"
  );
  // X2 est la propriete qui compte : le modele ne contraint aucune cle, donc
  // filtrer sur un vocabulaire ferait DISPARAITRE une saisie. Ce qu'on ne sait
  // pas nommer reste visible sous son nom brut.
  check(
    (texteLiens ?? "").includes("tableau-de-suivi"),
    "X2: une cle INCONNUE reste visible, rendue telle quelle"
  );
  // X3 : une cle sans adresse ne devient pas une ancre morte.
  const ancres = await s.page.$$eval("[data-section='liens'] a", (n) =>
    n.map((e) => e.getAttribute("href"))
  );
  check(
    ancres.length === ATTENDU.liens - 1 && !ancres.includes(""),
    `X3: la ligne SANS adresse n'est pas une ancre (${ancres.length} ancre(s) pour ${ATTENDU.liens} liens)`
  );
  check(
    (texteLiens ?? "").includes("sans adresse"),
    "X3b: ... et elle reste visible, avec son manque dit"
  );
  // X4 : AUCUN ETAT affiche a cote d'un lien. L'arbitrage du 21/07 interdit
  // le voyant ; il reviendrait aussi bien par un mot. On interdit donc le
  // vocabulaire, pas seulement la pastille.
  const motsInterdits = ["en ligne", "actif", "hors ligne", "disponible", "ok"];
  const trouve = motsInterdits.filter((m) => (texteLiens ?? "").toLowerCase().includes(m));
  check(
    liensPresents && trouve.length === 0,
    `X4: aucun mot suggerant un etat a cote d'un lien (section presente=${liensPresents}, trouve: ${trouve.join(",") || "aucun"})`
  );
  // X5 EST RETOURNEE (10/09, chantier C3). Elle exigeait l'INVERSE : « le lien du
  // depot n'est pas dans cette section », parce que le depot etait derive du
  // remote git et vivait dans le pouls du bureau. L'argument etait qu'un champ
  // saisissable doublonnerait un calcul juste ; son prix, mesure, etait qu'un
  // projet sans remote git n'avait aucun lien de depot et que personne ne pouvait
  // lui en donner un. Le depot est maintenant un lien comme les autres, et cet
  // ecran - qui n'en affichait AUCUN, meme derive - le montre enfin.
  //
  // Le compte fait partie de l'assertion : la regle n'est pas « le depot est la »
  // mais « le depot est la UNE fois ». Un depot stocke vit dans `links` ET est
  // resolu dans `depot` ; les composer sans dedupliquer afficherait deux adresses
  // pour la meme chose, et ce serait vert sur une assertion de simple presence.
  const ancresDepot = await s.page.$$eval("[data-section='liens'] a", (n) =>
    n.map((e) => e.textContent ?? "").filter((t) => t.toLowerCase().includes("dépôt"))
  );
  check(
    liensPresents && ancresDepot.length === 1,
    `X5: le lien du depot est dans les liens utiles, UNE seule fois (${ancresDepot.length} trouvee(s))`
  );

  // ---------- M : SECTIONS ET BLOC DE FIN, MEME SOURCE ----------
  // M3 - TEMOIN POSITIF d'abord : tout est rempli ici, donc AUCUN bloc de fin.
  const blocPlein = await s.page.$("[data-section='manques']");
  check(
    blocPlein === null,
    "M3 (temoin): un projet dont tout est rempli ne porte pas de bloc de fin"
  );

  await s.page.click("#retour");
  await s.page.waitForFunction(() => document.querySelector(".liste-projets") !== null, {
    timeout: 10_000,
  });
  await s.page.click("button.liste-projets__item[data-slug='vide']");
  // Meme regle : on attend le NOM du projet, present dans les deux versions.
  await s.page.waitForFunction(
    () => document.querySelector(".entete__projet")?.textContent === "Projet Vide",
    { timeout: 15_000 }
  );

  const manques = await s.page.$$eval("[data-manque]", (n) =>
    n.map((e) => e.getAttribute("data-manque"))
  );
  check(
    manques.includes("decisions") &&
      manques.includes("backlog") &&
      manques.includes("liens"),
    `M1: le projet vide ENUMERE ce qu'il n'a pas encore (recu ${manques.join(",")})`
  );
  // M2 : « aucune demande en attente » n'est PAS un manque. Une bonne nouvelle
  // listee parmi les trous se lirait comme un trou.
  check(
    !manques.includes("attente"),
    "M2: l'absence de demande en attente n'est pas rangee parmi les manques"
  );
  // M4 : LA SOURCE EST UNIQUE. Sur le projet vide, aucune section presente
  // n'apparait aussi dans le bloc de fin, et reciproquement. Deux listes
  // jumelles laisseraient passer un doublon ou un oubli.
  const sectionsVide = await s.page.$$eval("[data-section]", (n) =>
    n.map((e) => e.getAttribute("data-section")).filter((c) => c !== "manques")
  );
  const chevauche = sectionsVide.filter((c) => manques.includes(c));
  check(
    chevauche.length === 0,
    `M4: aucune section n'est a la fois presente et declaree manquante (${chevauche.join(",")})`
  );
  // M5 : le bloc dit OU vit le geste quand il existe. Sans ca, « aucune
  // decision consignee » se lit « ce telephone ne fait pas les decisions ».
  const texteManques = await lire("[data-section='manques']");
  check(
    (texteManques ?? "").includes("bureau"),
    "M5: le bloc de fin dit ou vit le geste, pas seulement qu'il manque"
  );

  check(s.consoleErrors.length === 0, `Z: 0 erreur console (${s.consoleErrors.join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srv) await new Promise((r) => srv.close(r));
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
