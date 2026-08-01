// Vecteur REFONTE TELEPHONE (lot B) - les quatre besoins de Matteo.
//
// Perimetre de ce vecteur : la page servie au telephone, chargee dans un
// navigateur au profil `mobile`. Il exerce ce qu'un pouce peut faire, et il
// exige de chaque geste qu'il sache ECHOUER - un vert incapable de rougir ne
// prouve rien.
//
// CE QU'IL COUVRE, ET POURQUOI CHAQUE POINT EXISTE :
//   N  le NOM, sur tout ce qui est SERVI. Perimetre declare : les cinq
//      chemins de la table COQUILLE plus le manifeste. Ecrit ici plutot que
//      sous-entendu : quatre fois le 31/07, un compte donne sans son
//      perimetre a laisse un residu. Un perimetre declare reste une
//      intention ; celui-ci est PARCOURU.
//   S  les TROIS ETATS. "au travail" n'est pas "au repos" n'est pas
//      "arrete". La page les ecrasait en "en marche", donc elle ne pouvait
//      pas repondre a la question que Matteo posait.
//   G  les GESTES, et leur echec. Un agent au repos s'eteint d'un appui ; un
//      agent AU TRAVAIL en demande deux, parce que la consequence n'est pas
//      la meme. Et un geste refuse par le moteur se voit.
//   P  le PLANNING, et le fait qu'une source non branchee ne se rende PAS
//      comme un bus vide.
//   R  le LIEN DE SECOURS : affiche, et surtout PAS range.
//
// Usage : node verify/mobile-refonte.verif.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchPage, makeCheck, freePort } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();

const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));
const { ensureProject, listProjects } = await import(path.join(RACINE, "sidecar/src/projects/model.mjs"));
const { buildDigest } = await import(path.join(RACINE, "sidecar/src/projects/aggregate.mjs"));
const { ouvrirAppairage, appairer, listerAppareils, accorderAgir } = await import(
  path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
);
const { STATUS } = await import(path.join(RACINE, "src/lib/status-agent.mjs"));

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-refonte-"));
ensureProject(WS, "atelier", { name: "Atelier" });

// Les trois etats que Matteo veut distinguer, PLUS les deux etats de bord.
// Le vocabulaire vient du contrat partage : aucun litteral de statut ecrit ici.
const AGENTS = [
  { slug: "forge", name: "Forge", status: STATUS.WORKING, color: "#131316", model: "opus" },
  { slug: "vigie", name: "Vigie", status: STATUS.IDLE, color: "#131316", model: null },
  { slug: "archiviste", name: "Archiviste", status: STATUS.STOPPED, color: "#131316", model: null },
];

// Journal des appels REELS au moteur : c'est lui qui dit si un geste a agi,
// pas l'apparence du bouton.
const appels = [];
let refuser = false;

const ORDRES = [
  {
    order_id: "OR-118",
    title: "Reprendre le pipeline",
    to: "forge",
    project: "atelier",
    status: "blocked",
    priority: "high",
    dispatched_at: new Date(Date.now() - 3600_000).toISOString(),
    blocked: { reason: "deux montants contradictoires, arbitrage attendu", at: null },
  },
  {
    order_id: "OR-119",
    title: "Collecte des sources",
    to: "vigie",
    project: "atelier",
    status: "acked",
    priority: "normal",
    dispatched_at: new Date(Date.now() - 7200_000).toISOString(),
    blocked: null,
  },
  // LIVRE PUIS CLOS PAR L'HUMAIN (ajoute le 01/08). Le decor n'avait aucun
  // ordre clos, donc l'ecran n'avait jamais eu a rendre ce cas : il affichait
  // « livré » pour un ordre que le bureau range en CLOS. Livre est une MESURE
  // du bus, clos est le seul GESTE humain du planning - les confondre efface
  // le travail de celui qui regarde.
  {
    order_id: "OR-120",
    title: "Refonte du selecteur",
    to: "forge",
    project: "atelier",
    status: "done",
    priority: "normal",
    dispatched_at: new Date(Date.now() - 10800_000).toISOString(),
    blocked: null,
    clos: { at: new Date(Date.now() - 600_000).toISOString() },
  },
];

function monter({ avecPlanning = true, avecLien = true } = {}) {
  return creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => listProjects(WS),
    digest: (slug) => buildDigest(WS, slug, { withGit: false }),
    etatAgents: () => AGENTS,
    listerOrdres: avecPlanning ? () => ORDRES : null,
    lienSentinelle: avecLien ? () => "http://127.0.0.1:8791/?s=SECRET-DE-VECTEUR" : null,
    eteindreAgent: (slug) => {
      if (refuser) throw new Error("le moteur refuse : agent verrouille");
      appels.push(["eteindre", slug]);
      return { slug, arrete: true };
    },
    rallumerAgent: (slug) => {
      if (refuser) throw new Error("le moteur refuse : agent verrouille");
      appels.push(["rallumer", slug]);
      return { slug, demarre: true };
    },
    sentinelleUrl: null,
  });
}

const port = await freePort(4651);
let srv = monter();
let s = null;
try {
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  const BASE = `http://127.0.0.1:${port}`;

  const { code } = ouvrirAppairage(WS);
  const app = appairer(WS, { code, appareil: { nom: "telephone de vecteur" } });
  check(app.ok === true, "A0: appairage reel (decor par le moteur)");
  // Droit d'AGIR : sans lui, l'ecran n'offre aucun bouton et les controles G
  // ne mesureraient rien.
  accorderAgir(WS, listerAppareils(WS)[0].id, { permanent: true });

  // ========================= N - LE NOM, SUR CE QUI EST SERVI =============
  // PERIMETRE DECLARE, et parcouru : les cinq chemins statiques de COQUILLE.
  const SERVIS = ["/", "/index.html", "/style.css", "/manifest.json", "/status-agent.mjs"];
  const fautifs = [];
  for (const chemin of SERVIS) {
    const r = await fetch(`${BASE}${chemin}`);
    const texte = await r.text();
    // On retire les commentaires avant de juger : ceux qui restent racontent
    // des evenements dates ou l'ancien nom est le nom EXACT de ce qui s'est
    // passe. Reecrire l'histoire pour faire propre serait un mensonge de plus.
    const sansCommentaires = texte
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/^[ \t]*\/\/.*$/gm, " ");
    if (/\bRoster\b/.test(sansCommentaires)) fautifs.push(chemin);
  }
  check(
    fautifs.length === 0,
    `N1: aucun des 5 chemins servis ne porte l'ancien nom hors commentaire (fautifs: ${fautifs.join(", ") || "aucun"})`
  );

  const man = await (await fetch(`${BASE}/manifest.json`)).json();
  check(
    man.name === "Berlioz" && man.short_name === "Berlioz",
    `N2: le manifeste nomme le produit (name=${man.name}, short_name=${man.short_name}) - c'est le libelle sous l'icone`
  );

  // Un manifeste qui declare une icone doit la SERVIR. Avant, les deux
  // repondaient 404 : une declaration sans referent.
  for (const icone of man.icons) {
    const r = await fetch(`${BASE}${icone.src}`);
    const octets = (await r.arrayBuffer()).byteLength;
    check(
      r.status === 200 && r.headers.get("content-type") === "image/png" && octets > 500,
      `N3: ${icone.src} est servie (HTTP ${r.status}, ${r.headers.get("content-type")}, ${octets} o)`
    );
  }

  // ========================= LA PAGE =====================================
  s = await launchPage({ device: "mobile", initStorage: { roster_jeton: app.jeton } });
  await s.page.goto(BASE, { waitUntil: "networkidle" });
  await s.page.waitForFunction(() => document.body.innerText.includes("Agents"), { timeout: 15_000 });
  await s.page.screenshot({ path: "verify/captures/mobile-b-accueil.png" });

  await s.page.click("#ouvrir-agents");
  await s.page.waitForFunction(() => document.querySelector(".ligne-agent") !== null, { timeout: 15_000 });

  // ========================= S - LES TROIS ETATS ==========================
  const etats = await s.page.evaluate(() =>
    [...document.querySelectorAll(".ligne-agent")].map((l) => ({
      slug: l.dataset.agent,
      libelle: l.querySelector(".ligne-agent__etat")?.textContent?.trim() ?? "",
      ton: l.querySelector(".ligne-agent__etat")?.dataset.etat ?? "",
      classePoint: l.querySelector(".point")?.className ?? "",
    }))
  );
  const par = Object.fromEntries(etats.map((e) => [e.slug, e]));
  check(
    par.forge?.libelle === "au travail",
    `S1: un agent qui travaille le DIT (recu "${par.forge?.libelle}")`
  );
  check(
    par.vigie?.libelle === "au repos",
    `S1: un agent au repos est distingue de celui qui travaille (recu "${par.vigie?.libelle}")`
  );
  check(
    par.archiviste?.libelle === "arrêté",
    `S1: un agent arrete est distingue des deux autres (recu "${par.archiviste?.libelle}")`
  );
  check(
    new Set([par.forge?.libelle, par.vigie?.libelle, par.archiviste?.libelle]).size === 3,
    "S2: les trois libelles sont DISTINCTS - plus d'ecrasement en 'en marche'"
  );
  check(
    new Set([par.forge?.classePoint, par.vigie?.classePoint, par.archiviste?.classePoint]).size === 3,
    "S2: et leurs pastilles aussi (la forme porte l'etat, pas seulement le mot)"
  );

  // CHARTE : le vermillon marque ce qui appelle un geste, JAMAIS un statut.
  const couleursStatut = await s.page.evaluate(() =>
    [...document.querySelectorAll(".ligne-agent .point")].flatMap((p) => {
      const st = getComputedStyle(p);
      return [st.backgroundColor, st.boxShadow];
    })
  );
  check(
    !couleursStatut.some((c) => /242,\s*68,\s*5/.test(String(c))),
    `S3: aucune pastille de statut ne porte le vermillon (regle de charte)`
  );
  await s.page.screenshot({ path: "verify/captures/mobile-b-agents.png" });

  // ========================= G - LES GESTES ==============================
  // G1 : un agent AU REPOS s'eteint d'un seul appui.
  appels.length = 0;
  await s.page.click(".ligne-agent[data-agent='vigie'] .bouton");
  await s.page.waitForFunction(() => true, { timeout: 1000 }).catch(() => {});
  let t0 = Date.now();
  while (appels.length === 0 && Date.now() - t0 < 8000) await s.page.waitForTimeout(100);
  check(
    appels.some(([g, sl]) => g === "eteindre" && sl === "vigie"),
    `G1: un agent AU REPOS s'eteint d'un appui (appels: ${JSON.stringify(appels)})`
  );

  // G2 : un agent AU TRAVAIL en demande DEUX. Le premier n'agit pas.
  await s.page.waitForFunction(() => document.querySelector(".ligne-agent[data-agent='forge'] .bouton") !== null, { timeout: 15_000 });
  appels.length = 0;
  await s.page.click(".ligne-agent[data-agent='forge'] .bouton");
  await s.page.waitForTimeout(1200);
  const apresPremier = await s.page.evaluate(() => ({
    libelle: document.querySelector(".ligne-agent[data-agent='forge'] .bouton")?.textContent?.trim() ?? "",
    note: document.querySelector(".ligne-agent[data-agent='forge'] .ligne-agent__note")?.textContent?.trim() ?? "",
  }));
  check(
    appels.length === 0,
    `G2: le PREMIER appui sur un agent au travail n'agit PAS (appels: ${JSON.stringify(appels)})`
  );
  check(
    /Confirmer/i.test(apresPremier.libelle),
    `G2: il arme une confirmation (bouton: "${apresPremier.libelle}")`
  );
  check(
    /interrompt son tour/i.test(apresPremier.note) && /pas supprimé/i.test(apresPremier.note),
    `G2: et la note dit ce qu'on interrompt, et qu'eteindre n'est pas supprimer ("${apresPremier.note.slice(0, 60)}...")`
  );
  await s.page.screenshot({ path: "verify/captures/mobile-b-confirmation.png" });

  await s.page.click(".ligne-agent[data-agent='forge'] .bouton");
  t0 = Date.now();
  while (appels.length === 0 && Date.now() - t0 < 8000) await s.page.waitForTimeout(100);
  check(
    appels.some(([g, sl]) => g === "eteindre" && sl === "forge"),
    `G2: le SECOND appui agit (appels: ${JSON.stringify(appels)})`
  );

  // G3 : LE GESTE SAIT ECHOUER. Le moteur refuse, et l'ecran ne pretend pas
  // que c'est fait. Levier explicite, pas une edition du code.
  //
  // Le refus PROVOQUE une erreur console (le serveur repond 400, le navigateur
  // la journalise). On releve donc le compteur AVANT de provoquer, pour ne
  // tolerer que ce qu'on a soi-meme declenche : elargir le filtre par commodite
  // epargnerait aussi les erreurs qu'on n'a pas voulues.
  const consoleAvantG3 = s.consoleErrors.length;
  check(consoleAvantG3 === 0, `G3: 0 erreur console AVANT le refus provoque (${s.consoleErrors.join(" | ")})`);
  refuser = true;
  await s.page.waitForFunction(() => document.querySelector(".ligne-agent[data-agent='archiviste'] .bouton") !== null, { timeout: 15_000 });
  appels.length = 0;
  await s.page.click(".ligne-agent[data-agent='archiviste'] .bouton");
  const ditEchec = await s.page
    .waitForFunction(
      () => /refuse|verrouill/i.test(document.querySelector(".ligne-agent[data-agent='archiviste'] .bouton")?.textContent ?? ""),
      { timeout: 15_000 }
    )
    .then(() => true)
    .catch(() => false);
  check(ditEchec, "G3: un geste REFUSE par le moteur s'affiche comme refuse, pas comme fait");
  check(appels.length === 0, "G3: et aucun appel n'a abouti (le refus est reel, pas cosmetique)");
  await s.page.screenshot({ path: "verify/captures/mobile-b-geste-refuse.png" });
  refuser = false;

  // ========================= R - LE LIEN DE SECOURS ======================
  await s.page.click("#afficher-secours");
  const lienAffiche = await s.page
    .waitForFunction(() => /s=SECRET-DE-VECTEUR/.test(document.getElementById("secours-lien")?.textContent ?? ""), {
      timeout: 15_000,
    })
    .then(() => true)
    .catch(() => false);
  check(lienAffiche, "R1: le lien de secours s'affiche, jeton compris");
  const bloc = await s.page.evaluate(() => document.getElementById("secours-lien")?.textContent ?? "");
  check(
    /Révoquer ce téléphone/.test(bloc) && /rm ~\/\.roster-sentinelle\/secret/.test(bloc),
    "R2: sa LIMITE est dite au moment ou on le donne, avec la commande de rotation"
  );
  // LA CONDITION DURE : affiche, PAS range. Un secret dans le stockage serait
  // relisible par n'importe quel script de la page.
  const stockage = await s.page.evaluate(() =>
    JSON.stringify(Object.fromEntries(Object.entries(localStorage)))
  );
  check(
    !/SECRET-DE-VECTEUR/.test(stockage),
    `R3: le secret n'entre PAS dans le stockage du navigateur (${stockage.slice(0, 80)})`
  );
  await s.page.screenshot({ path: "verify/captures/mobile-b-secours.png" });

  // ========================= P - LE PLANNING =============================
  await s.page.click("#retour");
  await s.page.waitForFunction(() => document.getElementById("ouvrir-planning") !== null, { timeout: 15_000 });
  await s.page.click("#ouvrir-planning");
  await s.page.waitForFunction(() => document.querySelector(".ligne-ordre") !== null, { timeout: 15_000 });
  const planning = await s.page.evaluate(() => ({
    ordre: [...document.querySelectorAll(".ligne-ordre")].map((l) => l.dataset.statut),
    texte: document.body.innerText,
  }));
  check(planning.ordre[0] === "blocked", `P1: ce qui est BLOQUE vient en tete (ordre: ${planning.ordre.join(", ")})`);
  check(
    planning.texte.includes("deux montants contradictoires"),
    "P1: un ordre bloque porte sa RAISON (une alerte sans motif deplace le probleme)"
  );
  check(planning.texte.includes("Reprendre le pipeline"), "P1: les ordres sont nommes");

  // P1-CLOS : un ordre clos ne se lit pas « livré ». Le bureau le range en
  // colonne CLOS ; la carte du telephone doit dire la meme chose, sinon les
  // deux surfaces du meme planning se contredisent sur le seul geste humain
  // qu'il porte - et pendant 18 jours le telephone est la seule surface.
  const clos = await s.page.evaluate(() => {
    const l = document.querySelector('.ligne-ordre[data-ordre="OR-120"]');
    return l ? { statut: l.dataset.statut, etat: l.querySelector(".ligne-ordre__etat")?.textContent?.trim() } : null;
  });
  check(clos?.etat === "clos", `P1-CLOS: un ordre clos se lit "clos" et non "livré" (lu: ${clos?.etat ?? "carte absente"})`);
  await s.page.screenshot({ path: "verify/captures/mobile-b-planning.png" });

  // Les seules erreurs console tolerees sont celles que G3 a PROVOQUEES, et
  // elles sont identifiees par ce qu'elles sont (un 400 de la requete refusee),
  // pas par le fait qu'elles soient arrivees apres.
  const nouvelles = s.consoleErrors.slice(consoleAvantG3);
  check(
    nouvelles.every((e) => /status of 400/.test(String(e))),
    `Z: apres G3, les seules erreurs console sont les 400 du refus provoque (${nouvelles.join(" | ") || "aucune"})`
  );
  await s.close();
  s = null;
  await new Promise((r) => srv.close(r));

  // ========================= P2 - SOURCE NON BRANCHEE ====================
  // Un planning non cable repond 501. L'ecran doit dire "lecture impossible",
  // JAMAIS "aucun ordre" - c'est le defaut du 31/07 rejoue un cran plus loin.
  srv = monter({ avecPlanning: false });
  const port2 = await freePort(4653);
  await new Promise((r) => srv.listen(port2, "127.0.0.1", r));
  const BASE2 = `http://127.0.0.1:${port2}`;
  const rep501 = await fetch(`${BASE2}/api/planning`, { headers: { "x-roster-appareil": app.jeton } });
  check(rep501.status === 501, `P2: planning non branche repond 501 et pas 404 (recu ${rep501.status})`);

  s = await launchPage({ device: "mobile", initStorage: { roster_jeton: app.jeton } });
  await s.page.goto(BASE2, { waitUntil: "networkidle" });
  await s.page.waitForFunction(() => document.getElementById("ouvrir-planning") !== null, { timeout: 15_000 });
  await s.page.click("#ouvrir-planning");
  const ditImpossible = await s.page
    .waitForFunction(() => /Lecture impossible/i.test(document.body.innerText), { timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  const ecran = await s.page.evaluate(() => document.body.innerText);
  check(ditImpossible, "P2: l'ecran dit LECTURE IMPOSSIBLE quand la source n'est pas branchee");
  check(
    !/Aucun ordre/i.test(ecran),
    "P2: et il n'annonce PAS un bus vide - une source absente n'est pas une absence de donnee"
  );
} finally {
  if (s) await s.close();
  if (srv) await new Promise((r) => srv.close(r));
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
