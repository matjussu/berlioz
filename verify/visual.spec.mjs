// Regression visuelle POC Roster - etats DETERMINISTES du mode navigateur.
// Baselines : verify/__baselines__/ (generees sous WSL2, commitees).
//
// Remplace la spec "AgentDesk" du design d'avant la refonte, morte depuis
// (elle attendait un texte qui n'existe plus : elle ne pouvait plus passer,
// donc ne surveillait plus rien).
//
// La spec monte ELLE-MEME le pont de dev sur un workspace jetable VIDE :
// les etats captures (premier lancement, panneau rituels vide) sont
// deterministes - aucune date, aucun contenu variable.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, expect } from "../../.claude/verify-kit/test.mjs";
import { settle } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ouvrirReglage, appMontee, ongletHaut, ouvrirAgent } from "./portes.mjs";

let pont = null;
let WS = null;

test.beforeAll(async () => {
  WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-visual-"));
  // Pont de test ISOLE sur un port libre, jamais 8790 (BACKLOG 6.17).
  //
  // SPECIFICITE DE CETTE SPEC, et une partie est SUPPOSEE, pas mesuree. Le
  // front n'est pas servi par la spec : elle navigue en `page.goto("/")`, donc
  // une baseURL et un serveur de front sont fournis par un runner Playwright
  // EXTERNE. MESURE : aucun fichier de config Playwright (baseURL/webServer) ni
  // script de lancement n'a ete trouve dans le depot au 19/08 - le mecanisme de
  // service reste donc a etablir cote operateur, non verifie ici. MESURE aussi :
  // le front lit `VITE_BRIDGE_PORT` (`src/lib/agentHost.ts:605`, defaut "8790")
  // pour savoir quel pont joindre.
  //
  // Consequence : pour que le front et CE pont visent le meme port sans jamais
  // 8790, l'operateur pose `VITE_BRIDGE_PORT` (une seule variable, heritee par
  // le front ET lue ici) ; la garde de pont-de-test refuse 8790. Sans elle, le
  // pont prend un port libre - il ne tue plus la prod (contrainte 6.17
  // satisfaite), mais le front resterait sur 8790 et ne le joindrait pas. La
  // coordination du port reste donc a la charge de l'operateur.
  const portFront = Number(process.env.VITE_BRIDGE_PORT) || null;
  // Enfant DOUBLURE : le seul test qui DEMARRE un agent (panneau actions, avec
  // le bouton Endormir visible-si-tournant) doit rester A SEC. Les autres tests
  // ne demarrent aucun agent, ce reglage leur est donc sans effet.
  pont = await demarrerPontDeTest({
    workspace: WS,
    portForce: portFront,
    env: { ROSTER_CHILD_PATH: path.resolve("sidecar/test/berlioz-child.mjs") },
  });
});

/** Appel du moteur par le pont de dev, pour ce que le decor ne peut pas ecrire
 *  lui-meme sans inventer un format. */
async function rpc(method, params) {
  const ws = new WebSocket(`ws://localhost:${pont.port}`);
  await new Promise((r, j) => {
    ws.addEventListener("open", r);
    ws.addEventListener("error", () => j(new Error("dev-bridge injoignable")));
  });
  try {
    return await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 15_000);
      ws.addEventListener("message", (e) => {
        for (const ligne of String(e.data).split("\n").filter(Boolean)) {
          let m;
          try {
            m = JSON.parse(ligne);
          } catch {
            continue;
          }
          if (m.id === 1) {
            clearTimeout(t);
            m.ok ? resolve(m.result) : reject(new Error(m.error?.message ?? "echec"));
          }
        }
      });
      ws.send(JSON.stringify({ id: 1, method, params }));
    });
  } finally {
    ws.close();
  }
}

test.afterAll(() => {
  pont?.arreter();
  if (WS) fs.rmSync(WS, { recursive: true, force: true });
});

test("premier lancement (2d)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("nouvel agent"),
    { timeout: 30_000 }
  );
  await settle(page);
  await expect(page).toHaveScreenshot("premier-lancement.png", { fullPage: false });
});

test("panneau rituels vide", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForFunction(appMontee, { timeout: 30_000 });
  await ouvrirReglage(page, "rituels");
  await page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("rituels existants"),
    { timeout: 10_000 }
  );
  await settle(page);
  await expect(page).toHaveScreenshot("rituels-vide.png", { fullPage: false });
});

// ---------------------------------------------------------------------------
// Surfaces ajoutees avec la repalettisation Berlioz (2026-07-26).
//
// Pourquoi ces quatre-la et pas d'autres : sur un espace de travail VIDE, ce
// sont les seules qui soient deterministes (aucune date, aucun contenu
// variable, aucun avatar - les avatars sont deterministes eux aussi, mais ils
// n'apparaissent qu'avec des agents, donc avec un espace garni).
//
// Ce qu'elles gardent : la derive silencieuse du mode CLAIR. C'est le mode qui
// n'avait jamais ete vu avant ce lot, donc celui ou une regression passerait
// inapercue le plus longtemps.
// ---------------------------------------------------------------------------

// Le savoir de navigation vit dans verify/portes.mjs : ces surfaces ont
// demenage de la colonne laterale vers l'onglet Reglages avec la refonte du
// 26/07, et un seul endroit le sait.
const panneau = (nom, porte, fichier) =>
  test(nom, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.waitForFunction(appMontee, { timeout: 30_000 });
    await ouvrirReglage(page, porte);
    await page.waitForFunction(
      (s) => document.querySelector(`[data-surface="${s}"]`) !== null,
      fichier,
      { timeout: 15_000 },
    );
    await settle(page);
    await expect(page).toHaveScreenshot(`${fichier}.png`, { fullPage: false });
  });

panneau("panneau canaux vide", "canaux", "canaux");
// VUE MOBILE : DEUX ZONES MASQUEES, ET C'EST LA TROISIEME FOIS DE LA SEMAINE.
//
// Cette baseline etait ROUGE sur `origin/main` a e9ddcd6, avant tout travail
// sur les arbitrages - constate en la rejouant sur main dans un arbre a part.
// Elle embarquait deux valeurs qui changent a chaque run : l'HEURE de la sonde
// (« Non mesure a 21:00:19 ») et l'ADRESSE de ce poste sur le tailnet, qui
// depend de la machine. Une baseline qui porte l'heure courante est rouge a la
// minute suivante ; rouge en permanence, elle ne protege plus rien.
//
// ON MASQUE, on ne relache pas le seuil. Un `maxDiffPixelRatio` laxiste
// laisserait passer bien autre chose qu'une horloge ; le masque dit exactement
// ce qui est exclu et pourquoi. Meme geste que sur le tableau de bord projet,
// et meme lecon que la PR #13.
//
// CE QUE LE MASQUE COUTE, dit plutot que tu : le RESULTAT de la sonde n'est
// plus garde par cette capture. Il l'est par `mobile-tailnet-ui.verif.mjs`,
// qui juge ses trois etats sur du texte et non sur des pixels.
test("panneau vue mobile", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForFunction(appMontee, { timeout: 30_000 });
  await ouvrirReglage(page, "mobile");
  await page.waitForFunction(
    () => document.querySelector('[data-surface="vue-mobile"]') !== null,
    { timeout: 15_000 },
  );
  await settle(page);
  await expect(page).toHaveScreenshot("vue-mobile.png", {
    fullPage: false,
    mask: [page.locator("[data-horloge]"), page.locator("[data-sonde]"), page.locator("[data-tailnet]")],
  });
});

test("creation d'agent", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForFunction(
    () => document.querySelector('[data-surface="premier-lancement"]') !== null,
    { timeout: 30_000 },
  );
  await page.click("[data-surface='premier-lancement'] button:text-is('Nouvel agent')");
  await page.waitForFunction(
    () => document.querySelector('[data-surface="creation-agent"]') !== null,
    { timeout: 15_000 },
  );
  await settle(page);
  await expect(page).toHaveScreenshot("creation-agent.png", { fullPage: false });
});

// ---------------------------------------------------------------------------
// LE TABLEAU DE BORD PROJET (lot 3, 01/08).
//
// POURQUOI IL N'ETAIT PAS COUVERT : les surfaces ci-dessus sont capturees sur
// un espace VIDE, ou elles sont deterministes. Le tableau de bord n'existe
// qu'avec un projet garni, donc personne ne l'avait jamais photographie - une
// surface qu'aucun vecteur ne chargeait. Le decor partage la rend accessible
// sans rien inventer : ses dates sont relatives, donc la capture est stable.
//
// CE QU'ELLE GARDE EN PARTICULIER, REECRIT LE 10/09 (chantier C3). Elle gardait
// « que le lien du depot reste dans le pouls et ne se duplique pas dans la
// section des liens saisis ». C'est l'inverse maintenant : le depot est un lien
// comme les autres, il vit dans le bloc « Liens utiles » pose en tete de page, et
// le pouls ne porte plus que la branche. Ce qui reste inchange, et qui est la
// vraie raison d'etre de cette capture : qu'AUCUN ETAT n'apparait a cote d'une
// adresse (arbitrage du 21/07).
//
// CETTE BASELINE EST PERIMEE PAR CE LOT et doit etre regeneree : le decor porte
// desormais un lien de depot, le bloc a change de place et de forme. Une baseline
// enregistre ce qui EST - la regarder avant de l'accepter est le seul moment ou
// elle mesure quelque chose.
// ---------------------------------------------------------------------------
test("tableau de bord projet, avec liens externes", async ({ page }) => {
  const { garnir } = await import("./decor-tableau-bord.mjs");
  const { ensureProject } = await import("../sidecar/src/projects/model.mjs");
  garnir(WS, ensureProject);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForFunction(appMontee, { timeout: 30_000 });
  await ongletHaut(page, "Projets");
  await page.click("button[data-projet='plein']");
  await page.waitForFunction(
    () => document.querySelector('[data-surface="tableau-bord-projet"]') !== null,
    { timeout: 15_000 },
  );
  await settle(page);
  // L'HORLOGE EST MASQUEE, pas toleree par un seuil. Un `maxDiffPixelRatio`
  // laxiste laisserait passer bien autre chose qu'une minute qui change ; le
  // masque dit exactement ce qui est exclu et pourquoi. Sans lui, cette
  // baseline serait rouge des la minute suivante - le defaut qu'on refuse de
  // repeindre sur « vue mobile », introduit par la porte de derriere.
  await expect(page).toHaveScreenshot("tableau-bord-projet.png", {
    fullPage: false,
    mask: [page.locator("[data-horloge]")],
  });
});

// ---------------------------------------------------------------------------
// L'ACCUEIL AVEC SES ARBITRAGES (lot 2 du chantier 4.0, 02/08).
//
// POURQUOI UNE BASELINE ICI. Le vecteur d'interactions prouve des points : la
// ligne est presente, le compte concorde, l'orphelin ne disparait pas. Il ne
// voit pas une phrase rendue dans le style d'une etiquette - 10 px en
// capitales interlettrees sur deux lignes - alors que c'est le seul endroit ou
// l'agent PARLE. Ce defaut-la existait a la premiere ecriture, et c'est la
// capture qui l'a montre avant qu'un humain le lise.
//
// DETERMINISME : le decor pose ses arbitrages a l'instant du run, donc leur
// anciennete se rend « a l'instant » aujourd'hui comme demain. L'horloge de la
// barre haute est MASQUEE - jamais un seuil laxiste a la place.
// ---------------------------------------------------------------------------
test("accueil, les arbitrages en attente", async ({ page }) => {
  const { garnir } = await import("./decor-arbitrages.mjs");
  const { MagasinArbitrages } = await import("../sidecar/src/decisions/magasin.mjs");
  garnir(WS, MagasinArbitrages);
  // UN AGENT DOIT EXISTER, sinon l'onglet accueil n'est pas monte du tout
  // (RosterWindow le gate sur `state.order.length > 0`) et la capture
  // garderait l'ecran de premier lancement en croyant garder l'accueil. Il est
  // cree par le VERBE du produit, jamais par une arborescence inventee.
  await rpc("agent.create", { slug: "intendant", name: "Intendant" });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForFunction(appMontee, { timeout: 30_000 });
  await page.waitForFunction(
    () => document.querySelector('[data-surface="arbitrages"] [data-arbitrage]') !== null,
    { timeout: 15_000 },
  );
  // Le bandeau (embarque depuis le lot 1) porte l'agenda (lot 3) : sans fixture, il
  // resout en CTA de connexion. On l'attend pour ne pas capturer "statut en cours".
  await page.waitForFunction(
    () => /Connecter Google Agenda/.test(document.querySelector('[data-surface="tableau-de-bord"]')?.textContent || ""),
    { timeout: 15_000 },
  );
  await settle(page);
  await expect(page).toHaveScreenshot("accueil-arbitrages.png", {
    fullPage: false,
    mask: [page.locator("[data-horloge]")],
  });
});

// ---------------------------------------------------------------------------
// LE TABLEAU DE BORD DE L'ACCUEIL (ordre 2026-09-08, lot 1 "socle visuel").
//
// POURQUOI UNE BASELINE ICI. Le vecteur (accueil-tableau-de-bord.verif.mjs)
// prouve des points : le bandeau est monte au-dessus du registre, les comptes
// concordent, 0 erreur console. Il ne voit pas la MISE EN PAGE d'ensemble - une
// colonne qui deborde, un bloc coupe, un alignement casse. On capture donc
// l'ELEMENT du bandeau, pas la page : l'espace partage accumule les agents et
// arbitrages des autres tests, la page entiere ne serait pas deterministe alors
// que le bandeau, lui, est statique. L'accueil n'est monte que si un agent
// existe (RosterWindow gate sur order.length > 0) : cree par le VERBE du produit,
// slug unique pour ne pas heurter les autres tests. L'HORLOGE est MASQUEE, jamais
// un seuil laxiste : c'est le seul noeud non deterministe, marque data-horloge
// exactement pour ca. La peau violet/pixel des maquettes est la refonte future
// (arbitrage 08/09) ; cette baseline garde le socle en charte 4 couleurs.
// ---------------------------------------------------------------------------
test("accueil, le tableau de bord (lot 3)", async ({ page }) => {
  await rpc("agent.create", { slug: "tdb", name: "Claudette", description: "dev" });
  // Lot 2 : le bloc Notes est fonctionnel. Baseline DETERMINISTE -> on pose un
  // etat de notes connu par le VERBE du produit (une cochee, une non). Le
  // workspace est partage entre tests, mais ce cas s'execute APRES accueil-
  // arbitrages (qui capture des notes vides) et les tests suivants n'affichent
  // pas le bandeau : pas de contamination. id/cree ne sont pas rendus, seuls
  // texte et etat coche le sont -> la capture est stable.
  for (const n of await rpc("notes.list")) await rpc("notes.remove", { id: n.id });
  const a = await rpc("notes.add", { texte: "Acheter du pain" });
  await rpc("notes.toggle", { id: a.id });
  await rpc("notes.add", { texte: "Repondre a Ella" });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForFunction(appMontee, { timeout: 30_000 });
  await page.waitForFunction(
    () => /Notes · 2/.test(document.querySelector('[data-surface="tableau-de-bord"]')?.textContent || ""),
    { timeout: 15_000 },
  );
  // AGENDA (lot 3) : pas de fixture ni de credentials ici -> le bloc Aujourd'hui
  // montre le CTA de connexion, JAMAIS un faux contenu (garantie du non-faux-
  // connecte, cote UI). On attend cet etat resolu (pas "statut en cours") avant de
  // capturer, sinon la baseline flake sur la transition.
  await page.waitForFunction(
    () => /Connecter Google Agenda/.test(document.querySelector('[data-surface="tableau-de-bord"]')?.textContent || ""),
    { timeout: 15_000 },
  );
  await settle(page);
  await expect(page.locator('[data-surface="tableau-de-bord"]')).toHaveScreenshot(
    "accueil-tableau-de-bord.png",
    { mask: [page.locator("[data-horloge]")] },
  );
});

// ---------------------------------------------------------------------------
// LE PANNEAU ROLE + PAIRS (C5, 21/08).
//
// POURQUOI UNE BASELINE ICI. Le vecteur d'interactions (role-pairs.verif.mjs)
// prouve des points : les chips proposent les autres agents, l'ecriture est
// bidirectionnelle, le role s'ecrit. Il ne voit pas la MISE EN PAGE du panneau -
// un chip coupe, une note bidirectionnelle qui deborde, un bouton desaligne.
// On capture l'ELEMENT (pas la page) : le panneau est deterministe sur un agent
// neuf (role vide, 0 pair, chips inactifs), sans horloge ni date a masquer.
// ---------------------------------------------------------------------------
test("panneau role + pairs, agent neuf", async ({ page }) => {
  // Trois agents : Vigie (celui qu'on regle) + deux pairs potentiels, sinon le
  // picker serait vide et la capture ne montrerait rien du geste. Crees par le
  // VERBE du produit, jamais par une arborescence inventee.
  await rpc("agent.create", { slug: "vigie", name: "Vigie" });
  await rpc("agent.create", { slug: "claudette", name: "Claudette", description: "dev" });
  await rpc("agent.create", { slug: "cm", name: "CM", description: "marketing" });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForFunction(appMontee, { timeout: 30_000 });
  await ouvrirAgent(page, "Vigie");
  await page.click("button[aria-label='Réglages de Vigie']");
  await page.waitForFunction(
    () => document.querySelector('[data-surface="role-pairs-agent"] [data-pair]') !== null,
    { timeout: 15_000 },
  );
  await settle(page);
  await expect(page.locator('[data-surface="role-pairs-agent"]')).toHaveScreenshot("role-pairs.png");
});

// ---------------------------------------------------------------------------
// L'ENTETE D'ACTIONS AVEC LE BOUTON "METTRE EN PAUSE" (C4 le 21/08, pause de
// l'ordre 2053 le 15/09).
//
// POURQUOI UNE BASELINE ICI. Le vecteur d'interactions (endormir-ui.verif.mjs)
// prouve la logique present/absent + le comportement. Il ne voit pas la MISE EN
// PAGE de la rangee de boutons - un bouton de pause mal aligne, qui deborde, ou
// coupe. On capture l'ELEMENT de l'entete (le statut "Au repos" est deterministe
// quand l'agent est idle, aucune horloge dans cette rangee). L'agent tourne sur
// l'enfant doublure (a sec), sinon le bouton, visible-si-tournant, ne serait pas la.
// BASELINE PERIMEE PAR CONSTRUCTION depuis l'ordre 2053 : la rangee a perdu
// Arreter et renomme le geste. A regenerer sur CETTE cible seulement.
// ---------------------------------------------------------------------------
test("entete d'actions agent, bouton Mettre en pause", async ({ page }) => {
  await rpc("agent.create", { slug: "vigie", name: "Vigie" });
  await rpc("agent.start", { agent: "vigie" });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForFunction(appMontee, { timeout: 30_000 });
  await ouvrirAgent(page, "Vigie");
  // On attend que l'agent TOURNE (le bouton n'apparait que idle/working), sinon
  // on photographierait l'etat "arrete" sans le bouton.
  await page.waitForFunction(() => document.querySelector('[data-action="endormir"]') !== null, { timeout: 20_000 });
  await settle(page);
  await expect(page.locator('[data-surface="agent-entete-actions"]')).toHaveScreenshot("agent-entete-endormir.png");
});

// ---------------------------------------------------------------------------
// LES CARTES PROVIDER DES REGLAGES (lot 2, 09/09).
//
// POURQUOI UNE BASELINE ICI. Les vecteurs d'interactions prouvent des points -
// le groupement existe, la bonne carte s'ouvre, la fraction s'affiche. Aucun ne
// voit ce qui fait l'interet de cette refonte : les LOGOS. Un tracé de marque
// mal cadre, deborde de son viewBox, ou invisible sur le fond, passe tous les
// tests fonctionnels sans exception.
//
// AGENT NEUF, ET C'EST LE BON DECOR : sans attribution, TOUTES les cartes sont
// repliees - donc toutes les en-tetes, donc tous les logos, sont a l'ecran en
// meme temps. C'est l'etat le plus dense en logos que le panneau puisse rendre.
//
// La section PLUGINS et pas les connecteurs : le releve de statut des
// connecteurs est une sonde reseau au cold-start, son compte passe de "statut en
// cours" a "0 connecte" - une baseline dessus flakerait sur la sonde, pas sur le
// rendu. Les logos des connecteurs sont juges par l'oracle vision sur les
// captures du vecteur, qui n'a pas cette contrainte.
// ---------------------------------------------------------------------------
test("cartes provider des reglages, agent neuf (toutes repliees)", async ({ page }) => {
  await rpc("agent.create", { slug: "vitrine", name: "Vitrine" });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForFunction(appMontee, { timeout: 30_000 });
  await ouvrirAgent(page, "Vitrine");
  await page.click("button[aria-label='Réglages de Vitrine']");
  await page.waitForFunction(
    () => document.querySelectorAll('[data-surface="plugins-skills-agent"] [data-carte-provider]').length >= 5,
    { timeout: 15_000 },
  );
  await settle(page);
  await expect(page.locator('[data-surface="plugins-skills-agent"]')).toHaveScreenshot(
    "reglages-cartes-provider.png",
  );
});
