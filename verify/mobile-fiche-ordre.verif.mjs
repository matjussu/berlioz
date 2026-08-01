// Vecteur FICHE D'UN ORDRE (lot C) - ouvrir, et ne jamais mentir sur la fraicheur.
//
// CE QU'IL JUGE :
//   A  la carte est une PORTE, avec l'affordance de la convention mesuree de
//      la page : le chevron marque ce qui s'ouvre.
//   B  la fiche porte les dix informations, confrontees aux VALEURS servies et
//      pas seulement presentes.
//   C  le retour va AU PLANNING et pas a l'accueil. Premier etat a deux
//      niveaux de ce fichier, dont la navigation est une chaine de drapeaux
//      plats et non une pile.
//   D  LA GARANTIE CENTRALE : la fiche NE SE FIGE PAS. Elle se rend depuis la
//      liste fraiche a chaque tick, jamais depuis une copie posee a
//      l'ouverture. C'est le defaut que le bureau porte deja
//      (`RosterWindow.tsx:80`, un OrderView dans un useState jamais re-derive)
//      et que « s'inspirer du modele ordinateur » importerait sans qu'on le
//      voie passer.
//   E  l'etat ne survit pas a son referent : un ordre disparu de la liste
//      ferme la fiche au lieu de la laisser ouverte sur un souvenir.
//
// SUR LA FALSIFICATION DE D, ET IL FAUT LE DIRE PLUTOT QUE DE FAIRE SEMBLANT.
// Il n'y a PAS de levier `ROSTER_SABOTAGE` ici : la propriete vit dans la page
// servie au navigateur, qui n'a aucun acces au mecanisme de sabotage - lequel
// lit une variable d'environnement dans le processus du sidecar. Lui en donner
// un supposerait d'injecter le drapeau dans le HTML servi, c'est-a-dire de
// faire entrer de la plomberie de test dans le chemin de production.
//
// Ce qui tient lieu de garde, et pourquoi c'est suffisant ICI : la propriete
// est mesuree par un DIFFERENTIEL REEL, avec un controle positif. On change
// l'ordre a la source, on VERIFIE que la route sert bien la nouvelle valeur
// (sans ce controle, un decor qui ne muterait pas rendrait « l'ecran n'a pas
// change » indistinguable de « l'ecran a suivi »), puis on exige que l'ecran
// suive. Et E est plus dur encore : une fiche figee ne peut pas se fermer
// toute seule.
//
// GARANTIE VACANTE, DECLAREE ET NON CORRIGEE : `cycle`.
//
// B9 exige que la fiche NOMME une dependance circulaire, et l'assertion est
// vraie - mais elle est exercee sur un decor ECRIT A LA MAIN. Aucun test de ce
// depot n'a jamais vu la ROUTE en servir un non nul, et ce n'est pas un oubli :
// un cycle n'est pas productible par le chemin reel, puisque `order.dispatch`
// genere l'identifiant et refuse celui qu'on lui donne (mesure du lot A). On ne
// peut donc pas faire dependre A de B et B de A par le verbe.
//
// Ce qui est prouve ici : la fiche sait rendre un cycle qu'on lui donne. Ce qui
// ne l'est pas : que le moteur puisse lui en donner un. Le jour ou un cycle
// arrivera en production, ce vecteur ne l'aura jamais vu passer par la route -
// c'est une propriete vraie a vide, comme la garantie 4.4 de la spec, et elle
// se leve avec un moyen de poser un `depends_on` circulaire, pas avec une
// assertion de plus.
//
// Usage : node verify/mobile-fiche-ordre.verif.mjs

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
const { NON_CLASSE } = await import(path.join(RACINE, "src/lib/non-classe.mjs"));

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-fiche-"));
ensureProject(WS, "atelier", { name: "Atelier" });

const AGENTS = [{ slug: "forge", name: "Forge", status: STATUS.WORKING, color: "#131316", model: "opus" }];

const IL_Y_A = (ms) => new Date(Date.now() - ms).toISOString();

// L'ORDRE COMPLET : toutes les etapes, les deux pannes, une echeance, un
// resume et une note de cloture. Il porte la forme du MOTEUR, celle que la
// projection recoit.
const COMPLET = {
  order_id: "OR-301",
  // TITRE LONG, et c'est le point : un titre court ne tronque jamais, donc il
  // ne mesurerait rien. Celui-ci depasse la largeur d'un telephone.
  title: "Reprendre le pipeline de bout en bout, y compris la reprise des sources",
  to: "forge",
  project: "atelier",
  from: "poste",
  priority: "high",
  deadline: "2026-08-15",
  dispatched_at: IL_Y_A(4 * 3600_000),
  status: "done",
  acked_at: IL_Y_A(3 * 3600_000),
  blocked: { reason: "deux montants contradictoires, arbitrage attendu", at: IL_Y_A(2 * 3600_000) },
  done_at: IL_Y_A(3600_000),
  summary: "pipeline repris, deux correctifs et un vecteur",
  clos: { at: IL_Y_A(600_000), note: "vu et integre", by: "ui" },
  cycle: ["OR-301", "OR-302"],
  amont_inconnu: ["OR-JAMAIS-VU"],
  aval_bloque: 2,
  depends_on: [],
  aval_ids: [],
  artifacts: [],
};

// L'ORDRE NU : aucune etape au-dela de l'envoi, aucune echeance, aucun projet.
// Sans lui, « la fiche affiche tout » et « la fiche affiche toujours les six
// etapes, dont quatre vides » rendraient le meme vert.
const NU = {
  ...COMPLET,
  order_id: "OR-302",
  title: "Ordre a peine parti",
  project: NON_CLASSE,
  deadline: null,
  status: "dispatched",
  acked_at: null,
  blocked: null,
  done_at: null,
  summary: null,
  clos: null,
  cycle: null,
  amont_inconnu: [],
  aval_bloque: 0,
};

let ORDRES = [COMPLET, NU];

const srv = creerServeurMobile({
  workspaceDir: WS,
  listerProjets: () => listProjects(WS),
  digest: (slug) => buildDigest(WS, slug, { withGit: false }),
  etatAgents: () => AGENTS,
  listerOrdres: () => ORDRES,
  listerApprobations: () => [],
  sentinelleUrl: null,
});

const port = await freePort(4731);
let s = null;
try {
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  const BASE = `http://127.0.0.1:${port}`;
  const { code } = ouvrirAppairage(WS);
  const app = appairer(WS, { code, appareil: { nom: "telephone fiche" } });
  accorderAgir(WS, listerAppareils(WS)[0].id, { permanent: true });

  s = await launchPage({ device: "mobile", initStorage: { roster_jeton: app.jeton } });
  const page = s.page;

  const ouvrirPlanning = async () => {
    await page.waitForFunction(() => document.getElementById("ouvrir-planning") !== null, {
      timeout: 15_000,
    });
    await page.click("#ouvrir-planning");
    await page.waitForFunction(() => document.querySelector(".ligne-ordre") !== null, {
      timeout: 15_000,
    });
  };

  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await ouvrirPlanning();

  // ========================= A - LA CARTE EST UNE PORTE ====================
  const affordance = await page.evaluate(() => {
    const c = document.querySelector('.ligne-ordre[data-ordre="OR-301"]');
    return c
      ? {
          chevron: c.querySelector(".chevron") !== null,
          role: c.getAttribute("role"),
          tab: c.getAttribute("tabindex"),
          etiquette: c.getAttribute("aria-label"),
        }
      : null;
  });
  check(affordance?.chevron === true, "A1: la carte porte le chevron - le marqueur de porte de cette page");
  check(
    affordance?.role === "button" && affordance?.tab === "0",
    `A2: et elle s'annonce comme un geste (role ${affordance?.role}, tabindex ${affordance?.tab})`
  );
  check(
    /Reprendre le pipeline/.test(affordance?.etiquette ?? ""),
    `A3: son etiquette nomme CE qu'elle ouvre (${affordance?.etiquette})`
  );

  await page.click('.ligne-ordre[data-ordre="OR-301"]');
  // `innerText` rend la casse TRANSFORMEE par la feuille de style : le titre de
  // section sort en capitales. On attend donc sans distinction de casse - une
  // attente qui porte sur ce qu'on a ECRIT plutot que sur ce que l'oeil RECOIT
  // expire au lieu de rougir, et une expiration ne mesure rien.
  await page.waitForFunction(() => /chronologie/i.test(document.body.innerText), { timeout: 15_000 });

  // ========================= B - LES DIX INFORMATIONS ======================
  const lire = () =>
    page.evaluate(() => ({
      titre: document.querySelector(".entete__projet")?.textContent?.trim() ?? "",
      source: document.querySelector(".entete__source")?.textContent?.trim() ?? "",
      etat: document.querySelector(".entete .ligne-ordre__etat")?.textContent?.trim() ?? "",
      etapes: [...document.querySelectorAll(".fiche__etape")].map((e) => ({
        libelle: e.querySelector(".fiche__quand")?.textContent?.trim(),
        motif: e.querySelector(".fiche__motif")?.textContent?.trim() ?? null,
      })),
      texte: document.body.innerText,
    }));
  const f = await lire();

  check(
    f.titre === "Reprendre le pipeline de bout en bout, y compris la reprise des sources",
    `B1: le titre, ENTIER (${f.titre})`
  );
  check(/Forge/.test(f.source) && /atelier/.test(f.source), `B2: l'agent et le projet (${f.source})`);
  check(f.etat === "clos", `B3: l'etat, cloture comprise - clos l'emporte sur livre (${f.etat})`);
  check(
    f.etapes.map((e) => e.libelle).join(",") === "Envoyé,Accusé,Bloqué,Livré,Clos",
    `B4: la chronologie, dans l'ordre (${f.etapes.map((e) => e.libelle).join(", ")})`
  );
  check(
    f.etapes.find((e) => e.libelle === "Bloqué")?.motif === "deux montants contradictoires, arbitrage attendu",
    "B5: l'etape bloquee porte SA raison"
  );
  check(
    f.etapes.find((e) => e.libelle === "Livré")?.motif === "pipeline repris, deux correctifs et un vecteur",
    "B6: l'etape livree porte le resume de livraison"
  );
  check(
    f.etapes.find((e) => e.libelle === "Clos")?.motif === "vu et integre",
    "B7: l'etape close porte la note - le texte que Matteo a ecrit lui-meme"
  );
  check(/2026-08-15/.test(f.texte), "B8: l'echeance");
  check(/OR-301 puis OR-302/.test(f.texte), "B9: le cycle est NOMME - c'est une erreur de dispatch, pas une donnee");
  check(
    /OR-JAMAIS-VU/.test(f.texte) && /n'avancera pas/.test(f.texte),
    "B10: l'amont inconnu est nomme, et la fiche dit ce qu'il implique"
  );

  // TEMOIN : l'ordre NU. Sans lui, « la fiche montre tout » et « la fiche
  // montre toujours six etapes dont quatre vides » rendraient le meme vert.
  await page.click("#retour");
  await page.waitForFunction(() => document.querySelector('.ligne-ordre[data-ordre="OR-302"]') !== null, {
    timeout: 15_000,
  });
  await page.click('.ligne-ordre[data-ordre="OR-302"]');
  await page.waitForFunction(() => /chronologie/i.test(document.body.innerText), { timeout: 15_000 });
  const nu = await lire();
  check(
    nu.etapes.map((e) => e.libelle).join(",") === "Envoyé",
    `B11: TEMOIN - une etape qui n'a pas eu lieu est ABSENTE, pas grisee (${nu.etapes.map((e) => e.libelle).join(", ")})`
  );
  check(
    !new RegExp(NON_CLASSE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(nu.texte) &&
      /non rattaché à un projet/.test(nu.source),
    `B12: TEMOIN - un ordre sans projet le DIT, sans jamais rendre la valeur reservee (${nu.source})`
  );
  check(
    /Aucune échéance déclarée/.test(nu.texte) && !/Dépendance circulaire/.test(nu.texte),
    "B13: TEMOIN - ce qui n'existe pas ne s'affiche pas, et l'absence d'echeance se DIT"
  );

  // ========================= C - LE RETOUR VA AU PLANNING ==================
  await page.click("#retour");
  await page.waitForFunction(
    () => document.querySelector("[data-groupe-agent]") !== null,
    { timeout: 15_000 }
  );
  const apresRetour = await page.evaluate(() => ({
    planning: document.querySelector("[data-groupe-agent]") !== null,
    accueil: document.getElementById("ouvrir-planning") !== null,
  }));
  check(
    apresRetour.planning && !apresRetour.accueil,
    "C1: le retour depuis la fiche revient AU PLANNING, pas a l'accueil"
  );

  // ========================= D - LA FICHE NE SE FIGE PAS ===================
  await page.click('.ligne-ordre[data-ordre="OR-301"]');
  await page.waitForFunction(() => /chronologie/i.test(document.body.innerText), { timeout: 15_000 });

  ORDRES = [{ ...COMPLET, title: "Titre change pendant que la fiche est ouverte" }, NU];

  // CONTROLE POSITIF : la route sert bien la nouvelle valeur. Sans lui, un
  // decor qui n'aurait pas mute rendrait « l'ecran n'a pas change » et
  // « l'ecran a suivi » indistinguables.
  const servi = await fetch(`${BASE}/api/planning`, {
    headers: { "x-roster-appareil": app.jeton },
  }).then((r) => r.json());
  check(
    servi.find((o) => o.order_id === "OR-301")?.title === "Titre change pendant que la fiche est ouverte",
    "D1: CONTROLE POSITIF - la route sert bien la nouvelle valeur"
  );

  let suivi = true;
  try {
    await page.waitForFunction(
      () => /Titre change pendant que la fiche est ouverte/.test(document.body.innerText),
      { timeout: 25_000 }
    );
  } catch {
    suivi = false;
  }
  check(suivi, "D2: la fiche SUIT la donnee fraiche au tick suivant - elle n'est pas figee a l'ouverture");

  // DECOR REMIS EN PLACE. La section D a change le titre de OR-301 pour mesurer
  // la fraicheur ; les sections suivantes mesurent le TITRE LONG. Sans cette
  // remise, elles jugeaient le titre court laisse par D - une section qui
  // mesure le decor qu'une autre a modifie rend un verdict sur autre chose que
  // ce qu'elle annonce, et c'est ainsi que I1 a rougi la premiere fois.
  ORDRES = [COMPLET, NU];
  await page.waitForFunction(
    (t) => document.body.innerText.includes(t),
    COMPLET.title.slice(0, 40),
    { timeout: 25_000 }
  );

  // ========================= F - LE PIED DE FICHE ET SON TEMOIN UNIQUE =====
  //
  // Depuis que clore est permis sur tous les statuts (arbitrage du 01/08), le
  // SEUL etat ou l'un des deux gestes ne doit pas etre offert est un ordre
  // DEJA CLOS. C'est donc le seul temoin possible - sans lui, « le geste est
  // offert » et « il est offert toujours et partout » rendent le meme vert.
  await page.click("#retour");
  await page.waitForFunction(() => document.querySelector('.ligne-ordre[data-ordre="OR-301"]') !== null, {
    timeout: 15_000,
  });
  await page.click('.ligne-ordre[data-ordre="OR-301"]');
  await page.waitForFunction(() => document.getElementById("geste-ordre") !== null, { timeout: 15_000 });
  const piedClos = await page.evaluate(() => {
    const b = document.getElementById("geste-ordre");
    const p = document.querySelector(".fiche__pied");
    return {
      geste: b?.dataset.geste,
      libelle: b?.textContent?.trim(),
      position: p ? getComputedStyle(p).position : null,
      texte: document.body.innerText,
    };
  });
  check(
    piedClos.geste === "rouvrir" && piedClos.libelle === "Rouvrir",
    `F1: TEMOIN - un ordre DEJA CLOS n'offre pas « clore » mais « rouvrir » (${piedClos.geste})`
  );
  check(
    piedClos.position === "sticky",
    `F2: le pied est de position stable - un bouton d'action ne bouge pas sous le doigt entre deux repeints (${piedClos.position})`
  );
  check(
    /2 ordres attendent toujours celui-ci/.test(piedClos.texte) && /Clore n'est pas livrer/.test(piedClos.texte),
    "F3: un ordre clos DIT ce que sa cloture ne debloque pas - sinon on recree le blocage silencieux"
  );

  // ========================= I - LE TITRE N'EST PAS TRONQUE ================
  //
  // MESURE ICI, et pas plus haut : la fiche de OR-301 est ouverte a cet
  // instant precis. Un premier jet placait ce bloc apres un retour au
  // planning - il mesurait donc le titre « Planning », court et jamais
  // tronque, et rendait un verdict sur un ecran qu'il n'avait pas ouvert.
  //
  // Demande de Matteo apres usage reel (01/08) : « c'est vraiment important de
  // garder l'information lorsqu'on travaille ». L'en-tete coupait a « La fiche
  // d'ordre sur... » sur l'ecran dont le titre EST la donnee principale.
  //
  // SUR PLUSIEURS LIGNES, PAS EN PLUS PETIT - c'est son arbitrage, et les deux
  // moities se mesurent separement : I2 dit que rien n'est coupe, I4 dit que
  // ce n'est pas obtenu en reduisant la taille.
  const titre = await page.evaluate(() => {
    const e = document.querySelector(".entete__projet");
    if (!e) return null;
    const c = getComputedStyle(e);
    return {
      texte: e.textContent,
      rendu: e.innerText,
      deborde: e.scrollWidth > e.clientWidth + 1,
      hauteur: e.getBoundingClientRect().height,
      ligne: parseFloat(c.lineHeight),
      taille: c.fontSize,
      coupure: c.textOverflow,
      retour: c.whiteSpace,
    };
  });
  check(
    titre?.texte === "Reprendre le pipeline de bout en bout, y compris la reprise des sources",
    `I1: le titre rendu est le titre COMPLET (recu: ${JSON.stringify(titre?.texte)})`
  );
  check(!titre?.deborde, `I2: et il ne deborde pas de son cadre (scroll ${titre?.deborde})`);
  check(
    titre && titre.hauteur > titre.ligne * 1.5,
    `I3: il occupe PLUSIEURS lignes (${Math.round(titre?.hauteur)}px pour une ligne de ${Math.round(titre?.ligne)}px)`
  );


  await page.click("#retour");
  await page.waitForFunction(() => document.querySelector('.ligne-ordre[data-ordre="OR-302"]') !== null, {
    timeout: 15_000,
  });
  await page.click('.ligne-ordre[data-ordre="OR-302"]');
  await page.waitForFunction(() => document.getElementById("geste-ordre") !== null, { timeout: 15_000 });
  const piedOuvert = await page.evaluate(() => {
    const b = document.getElementById("geste-ordre");
    return { geste: b?.dataset.geste, libelle: b?.textContent?.trim(), texte: document.body.innerText };
  });
  check(
    piedOuvert.geste === "clore",
    `F4: un ordre NON clos offre « clore », meme jamais accuse - le gate est tombe (${piedOuvert.geste})`
  );
  check(
    /Réversible/.test(piedOuvert.texte) && !/2 ordres attendent/.test(piedOuvert.texte),
    "F5: et il dit que le geste se defait, sans afficher un aval qu'il n'a pas"
  );

  await page.click("#retour");
  await page.waitForFunction(() => document.querySelector("[data-groupe-agent]") !== null, { timeout: 15_000 });

  // I4, TEMOIN POSITIF, mesure sur l'ECRAN VOISIN dans le meme run : le titre
  // du planning garde la meme taille et sa troncature. La fiche n'a donc pas
  // ete obtenue en rapetissant le texte, et le changement ne s'est pas repandu
  // aux autres ecrans.
  const titrePlanning = await page.evaluate(() => {
    const e = document.querySelector(".entete__projet");
    const c = e ? getComputedStyle(e) : null;
    return c
      ? { taille: c.fontSize, retour: c.whiteSpace, entier: e.classList.contains("entete__projet--entier") }
      : null;
  });
  check(
    titrePlanning?.taille === titre?.taille,
    `I4: TEMOIN - meme taille de titre que l'ecran voisin (${titre?.taille} contre ${titrePlanning?.taille}) : plusieurs lignes, pas plus petit`
  );
  check(
    titrePlanning?.retour === "nowrap" && titrePlanning?.entier === false,
    `I5: TEMOIN - les AUTRES ecrans gardent leur troncature (${titrePlanning?.retour}) : le changement ne s'est pas repandu`
  );

  // ========================= E - L'ETAT NE SURVIT PAS A SON REFERENT =======
  ORDRES = [NU];
  let referme = true;
  try {
    await page.waitForFunction(
      () => document.querySelector("[data-groupe-agent]") !== null && !/chronologie/i.test(document.body.innerText),
      { timeout: 25_000 }
    );
  } catch {
    referme = false;
  }
  check(
    referme,
    "E1: un ordre disparu de la liste FERME la fiche et rend le planning - une fiche figee ne saurait pas se fermer"
  );
} finally {
  await s?.close?.();
  await new Promise((r) => srv.close(r));
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
