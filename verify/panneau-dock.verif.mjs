// VECTEUR DU DOCK DES FICHES D'AGENT (refonte V7, lot 2a).
//
// Ce qu'il protege, dans l'ordre de l'ordre du 11/09 (14h20) :
//   - LA PORTE : un agent s'ouvre depuis l'accueil par la porte inchangee
//     (verify/portes.mjs, `ouvrirAgent`) ;
//   - LE FOND 1w : pas de voile, le fond glisse de 26 px et RESTE cliquable.
//     C'est par lui qu'on ouvre une deuxieme fiche sans fermer la premiere ;
//   - D4 : la fiche lue garde sa largeur, les autres se replient en bande
//     (avatar, etat, dernier message) et se deplient au clic ; quatre au plus ;
//   - LA GARANTIE NEUVE : replier une fiche ne perd pas son fil. Meme noeud de
//     conversation, meme brouillon, meme position de lecture. Levier
//     `repli-demonte-la-fiche`, et le temoin EXIGE qu'il rougisse ;
//   - Echap et Fermer, la persistance `berlioz.apanel` par espace de travail, la
//     poignee (souris et clavier), 1024 x 700 et 2560, le changement d'onglet ;
//   - LE CYCLE DE VIE (ordre 2026-09-15-2053) : "Mettre en pause" en en-tete sur
//     un vivant ; sur l'ecran d'etat, l'en-tete ne garde que Reglages et Fermer,
//     et le corps porte le seul geste de reprise ; "En pause" dans la puce pour un
//     endormi comme pour un arrete (cles distinctes gardees) ; la ligne d'heure
//     mesuree (stopped_at) ou le creux ; Arreter dans Reglages > Moteur, desactive
//     avec sa raison ; les transitions de la flotte, coupees sous mouvement reduit.
//     Le levier `endormi-comme-arrete` a change de sens et vit dans
//     endormir-ui.verif.mjs ; ici, le temoin de `pause-heure-de-rendu`, rouge exige.
//   - LE MANQUE MOTEUR qui desactive "Arreter" sur un endormi, mesure et non
//     suppose : un `agent.stop` sur un endormi ne l'empeche pas de se reveiller.
//
// ZERO QUOTA : dev-bridge sur espace jetable + enfant doublure (berlioz-child).
// Le pont est MONO-CLIENT : une seule page a la fois, et les `rpc` hors page.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startPreview, launchPage, makeCheck, gotoWithRetry, settle } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ongletHaut, ouvrirAgent } from "./portes.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const OUT = "verify/captures/panneau";
fs.mkdirSync(OUT, { recursive: true });

const WS = path.join(os.tmpdir(), "berlioz-panneau-dock");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

// GRACE DU WATCHDOG A 60 s (patron de graphe.verif.mjs et reglages-hub.verif.mjs). Le pont
// auto-termine le moteur 10 s apres le depart du dernier client desktop (dev-bridge.mjs
// l.122-165). Entre la page B et la page D, la mesure moteur ne passe que par des rpc :
// deux runs du 15/09 ont depasse les 10 s et la page suivante n'a plus trouve de moteur
// (VERDICT INCOMPLET, ligne watchdog dans le log). L'ecart est a la limite : fragile par
// nature, d'ou la grace plutot qu'un reordonnancement.
const pont = await demarrerPontDeTest({ workspace: WS, env: { ROSTER_CHILD_PATH: ENFANT, ROSTER_WATCHDOG_GRACE_MS: "60000" } });

async function rpc(method, params) {
  const ws = new WebSocket(`ws://localhost:${pont.port}`);
  await new Promise((r, j) => {
    ws.addEventListener("open", r);
    ws.addEventListener("error", () => j(new Error("dev-bridge injoignable")));
  });
  try {
    return await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 20_000);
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
const attendreStatut = async (slug, cible, ms = 8000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if ((await rpc("agent.status", { agent: slug })).status === cible) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
};

// CINQ agents : le cinquieme est celui qui fait fermer la plus ancienne fiche.
// Des noms qu'aucun autre bouton de l'accueil ne porte (`has-text` prend le
// premier bouton qui CONTIENT le texte).
const AGENTS = [
  ["vigie", "Vigie"],
  ["claudette", "Claudette"],
  ["frontia", "Frontia"],
  ["jarvis", "Jarvis"],
  ["vera", "Vera"],
];
for (const [slug, name] of AGENTS) {
  await rpc("agent.create", { slug, name, description: "decor du dock", allowed_tools: ["Read"], claude_md: `# ${name}\n` });
}
await rpc("agent.create", { slug: "envoyeur", name: "Envoyeur" }); // identite d'emetteur du bus
await rpc("agent.start", { agent: "vigie" });
await rpc("agent.start", { agent: "claudette" });
check(await attendreStatut("vigie", "idle"), "decor : Vigie tourne (au repos)");
check(await attendreStatut("claudette", "idle"), "decor : Claudette tourne (au repos)");

const srv = await startPreview({ command: pont.viteCommand() });

// --------------------------------------------------------------------------
// Outils de lecture de la page
// --------------------------------------------------------------------------
const lireDock = (page) =>
  page.evaluate(() => {
    const d = document.querySelector('[data-surface="panneau-agent"]');
    if (!d) return null;
    // Une fiche qui SORT (fondu de fermeture, `data-sortie`) n'est plus ouverte :
    // elle est comptee a part, et `attendreSorties` exige qu'elle quitte le DOM.
    const toutes = [...d.querySelectorAll("[data-fiche]")];
    const fiches = toutes
      .filter((f) => !f.hasAttribute("data-sortie"))
      .map((f) => ({
        slug: f.getAttribute("data-fiche"),
        lue: f.getAttribute("data-lue") === "oui",
        largeur: Math.round(f.getBoundingClientRect().width),
        bande: f.querySelector("[data-bande]")?.getAttribute("data-bande") ?? null,
      }));
    return {
      fiches,
      sortantes: toutes.length - fiches.length,
      largeur: Math.round(d.getBoundingClientRect().width),
      lue: fiches.find((f) => f.lue)?.slug ?? null,
    };
  });
const slugs = (etat) => (etat?.fiches ?? []).map((f) => f.slug).join(",");
/** Les fiches fermees quittent le DOM a la fin de leur sortie (380 ms). */
const attendreSorties = (page) =>
  page
    .waitForFunction(() => !document.querySelector("[data-fiche][data-sortie]"), null, { timeout: 2000 })
    .then(() => true)
    .catch(() => false);

/** Ouvrir un agent PAR LE FOND : clic sur le nom de sa ligne, a gauche - le
 *  geste d'un utilisateur, le centre de la ligne pouvant etre sous le dock. */
async function ouvrirParLeFond(page, nom) {
  await page.click(`[data-surface="accueil"] button:has-text('${nom}')`, { position: { x: 40, y: 12 } });
  await settle(page, { extraMs: 250 });
}

async function nouvellePage({ reducedMotion = "reduce", initStorage = null, largeur = 1440, hauteur = 900 } = {}) {
  const s = await launchPage({ device: "desktop", reducedMotion, ...(initStorage ? { initStorage } : {}) });
  const erreurs = [];
  s.page.on("console", (m) => m.type() === "error" && erreurs.push(m.text()));
  s.page.on("pageerror", (e) => erreurs.push(String(e)));
  await s.page.setViewportSize({ width: largeur, height: hauteur });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  return { s, page: s.page, erreurs };
}

/** Remplir le fil de Claudette jusqu'a ce qu'il deborde, puis le remonter en
 *  haut et poser un brouillon NON envoye. Rend la course du fil. */
async function remplirFil(page, slug, tours = 6) {
  const zone = `[data-fiche="${slug}"] textarea`;
  await page.waitForFunction((z) => {
    const t = document.querySelector(z);
    return t && !t.disabled;
  }, zone, { timeout: 30_000 });
  for (let i = 0; i < tours; i++) {
    await page.fill(zone, `Tour ${i + 1} chez ${slug}.`);
    await page.click(`[data-fiche="${slug}"] button[aria-label='Envoyer']`);
    await page.waitForFunction(
      ({ s, n }) =>
        (document.querySelector(`[data-fiche="${s}"]`)?.innerText.match(/le correctif tient en une ligne de garde/gi) ?? []).length >= n,
      { s: slug, n: i + 1 },
      { timeout: 30_000 },
    );
  }
  await settle(page, { extraMs: 300 });
  return page.evaluate((s) => {
    const f = document.querySelector(`[data-fiche="${s}"] [data-fil="conversation"]`);
    f.scrollTop = 0;
    f.dispatchEvent(new Event("scroll"));
    f.dataset.temoin = "lot2a";
    return Math.round(f.scrollHeight - f.clientHeight);
  }, slug);
}

/** Ce qui survit a un repli puis un depli, lu sur la fiche. */
const lireSurvie = (page, slug) =>
  page.evaluate((s) => {
    const f = document.querySelector(`[data-fiche="${s}"] [data-fil="conversation"]`);
    const t = document.querySelector(`[data-fiche="${s}"] textarea`);
    return {
      noeud: f?.dataset.temoin === "lot2a",
      brouillon: t?.value ?? null,
      scrollTop: f ? Math.round(f.scrollTop) : null,
      course: f ? Math.round(f.scrollHeight - f.clientHeight) : 0,
    };
  }, slug);

const BROUILLON = "Brouillon pas encore envoyé, il doit survivre au repli.";

/** Le scenario du repli : Claudette lue, fil charge, brouillon ; on ouvre
 *  Vigie par le fond (Claudette se replie), puis on deplie Claudette. */
async function scenarioRepli(page) {
  await ouvrirAgent(page, "Claudette");
  const course = await remplirFil(page, "claudette");
  await page.fill('[data-fiche="claudette"] textarea', BROUILLON);
  await ouvrirParLeFond(page, "Vigie");
  const replie = await lireDock(page);
  await page.click('[data-surface="panneau-agent"] button[aria-label="Claudette"]');
  await settle(page, { extraMs: 400 });
  return { course, replie, survie: await lireSurvie(page, "claudette"), deplie: await lireDock(page) };
}

// ==========================================================================
// PAGE A - le dock, mouvement reduit (geometrie immediate)
// ==========================================================================
{
  const { s, page, erreurs } = await nouvellePage();
  try {
    await ouvrirAgent(page, "Vigie");
    let d = await lireDock(page);
    check(d?.fiches.length === 1 && d.lue === "vigie", `PORTE : l'accueil ouvre la fiche de Vigie (${slugs(d)})`);
    check(Math.abs((d?.fiches[0]?.largeur ?? 0) - 480) <= 1, `une fiche seule fait 480 px par defaut (${d?.fiches[0]?.largeur})`);

    // --- le fond 1w ---
    // LE POINT SONDE EST CALCULE, PLUS CODE EN DUR (15/09, ordre 2053). Il etait (160, 420) : dans la 1re
    // ligne de la flotte a 974de4f, il a glisse dans la reglette de liens quand #212 a rehausse le ciel.
    // Mesure : meme rouge sur main seul (A/B sous flock, 62/1), et les ouvertures par le fond restaient
    // vertes. On vise le milieu de la partie VISIBLE de la 1re ligne de la flotte, a gauche du dock, et on
    // exige que ce point soit DANS l'accueil et HORS du dock : c'est l'intention (pas de voile). Lire la
    // surface la plus proche recasserait au prochain sous-bloc de l'accueil ; elle reste lue pour le message.
    const fond = await page.evaluate(() => {
      const f = document.querySelector("[data-fond]");
      const dock = document.querySelector('[data-surface="panneau-agent"]');
      const ligne = document.querySelector("[data-flotte] [data-agent]")?.getBoundingClientRect();
      const bordDock = dock ? dock.getBoundingClientRect().left : window.innerWidth;
      const x = ligne ? Math.round(ligne.left + Math.min(40, (Math.min(ligne.right, bordDock) - ligne.left) / 2)) : null;
      const y = ligne ? Math.round(ligne.top + ligne.height / 2) : null;
      const sous = x != null ? document.elementFromPoint(x, y) : null;
      const haut = (sel) => {
        const r = document.querySelector(sel)?.getBoundingClientRect();
        return r ? [Math.round(r.top), Math.round(r.bottom)] : null;
      };
      // TEMOIN, dans la meme page : le centre du dock doit se lire DANS le dock. Sans lui, « hors du dock »
      // pourrait etre vrai partout (un selecteur de dock faux rendrait toujours faux).
      const temoinDock = (() => {
        if (!dock) return null;
        const r = dock.getBoundingClientRect();
        const s = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { dansDock: !!s?.closest('[data-surface="panneau-agent"]'), dansAccueil: !!s?.closest('[data-surface="accueil"]') };
      })();
      return {
        decale: f?.hasAttribute("data-decale") ?? false,
        left: f ? getComputedStyle(f).left : null,
        ombre: dock ? getComputedStyle(dock).boxShadow : null,
        voile: !!document.querySelector('[data-surface="panneau-agent"] button[aria-label="Fermer le panneau"]'),
        point: x != null ? [x, y] : null,
        gaucheDuDock: x != null && x < bordDock,
        dansAccueil: !!sous?.closest('[data-surface="accueil"]'),
        dansDock: !!sous?.closest('[data-surface="panneau-agent"]'),
        sousLePointeur: sous?.closest("[data-surface]")?.getAttribute("data-surface") ?? null,
        mise: { ciel: haut(".rk-ciel"), reglette: haut('[data-surface="reglette-liens"]'), ligne: ligne ? [Math.round(ligne.top), Math.round(ligne.bottom)] : null },
        temoinDock,
      };
    });
    check(fond.decale && fond.left === "-26px", `FOND 1w : le fond glisse de 26 px (${fond.left})`);
    check(!!fond.ombre && fond.ombre !== "none", `FOND 1w : le dock porte l'ombre dure (${fond.ombre})`);
    check(!fond.voile, "FOND 1w : plus de voile qui ferme au clic");
    check(
      !!fond.point && fond.gaucheDuDock && fond.dansAccueil && !fond.dansDock,
      `FOND 1w : a gauche du dock, le pointeur tombe dans l'accueil (point ${JSON.stringify(fond.point)}, surface la plus proche ${fond.sousLePointeur}, haut/bas ciel-reglette-1re ligne ${JSON.stringify(fond.mise)})`,
    );
    check(
      !!fond.temoinDock && fond.temoinDock.dansDock,
      `TEMOIN FOND 1w : le centre du dock se lit dans le dock (${JSON.stringify(fond.temoinDock)}) - sans lui, "hors du dock" pourrait etre vrai partout`,
    );

    // --- une deuxieme fiche PAR LE FOND ---
    await ouvrirParLeFond(page, "Claudette");
    d = await lireDock(page);
    const vigie = d?.fiches.find((f) => f.slug === "vigie");
    const claudette = d?.fiches.find((f) => f.slug === "claudette");
    check(slugs(d) === "vigie,claudette" && d.lue === "claudette", `le fond reste cliquable : Claudette s'ouvre a cote de Vigie (${slugs(d)}, lue ${d?.lue})`);
    check(Math.abs((claudette?.largeur ?? 0) - 480) <= 1, `D4 : la fiche lue garde sa largeur (${claudette?.largeur})`);
    check(vigie?.bande === "large" && Math.abs(vigie.largeur - 168) <= 1, `D4 : Vigie se replie en bande (${vigie?.bande}, ${vigie?.largeur} px)`);
    const bande = await page.evaluate(() => {
      const b = document.querySelector('[data-fiche="vigie"] [data-bande]');
      const r = b?.getBoundingClientRect();
      return {
        avatar: !!b?.querySelector("[data-avatar]"),
        etat: b?.querySelector("[data-etat]")?.getAttribute("data-etat") ?? null,
        message: b?.querySelector("[data-bande-message]")?.textContent?.trim() ?? null,
        visible: !!r && r.width > 0 && r.height > 0,
      };
    });
    check(bande.visible && bande.avatar && bande.etat === "idle", `la bande porte l'avatar et l'etat (${bande.etat})`);
    check(bande.message === "Aucun message", `la bande dit un fil vide sans rien inventer ("${bande.message}")`);
    await page.screenshot({ path: path.join(OUT, "dock-1440-deux-fiches.png") });

    // --- LA GARANTIE : replier ne perd pas le fil ---
    const course = await remplirFil(page, "claudette");
    await page.fill('[data-fiche="claudette"] textarea', BROUILLON);
    check(course > 300, `decor valide : le fil de Claudette deborde (${course} px) - sans course, "la position survit" n'a pas de sens`);
    await page.click('[data-surface="panneau-agent"] button[aria-label="Vigie"]');
    await settle(page, { extraMs: 300 });
    d = await lireDock(page);
    check(d?.lue === "vigie", `cliquer la bande de Vigie la deplie (lue ${d?.lue})`);
    const msg = await page.evaluate(() => document.querySelector('[data-fiche="claudette"] [data-bande-message]')?.textContent ?? "");
    check(/le correctif tient en une ligne de garde/i.test(msg), `la bande de Claudette montre son dernier message ("${msg.slice(0, 48)}")`);
    await page.click('[data-surface="panneau-agent"] button[aria-label="Claudette"]');
    await settle(page, { extraMs: 400 });
    const survie = await lireSurvie(page, "claudette");
    check(survie.noeud, "REPLI : le fil de Claudette est le MEME noeud apres repli et depli (jamais demonte)");
    check(survie.brouillon === BROUILLON, `REPLI : le brouillon non envoye survit ("${(survie.brouillon ?? "").slice(0, 24)}")`);
    check(survie.course > 300 && (survie.scrollTop ?? 9999) <= 64, `REPLI : la position de lecture survit (scrollTop ${survie.scrollTop} sur ${survie.course})`);

    // --- quatre au plus, la plus ancienne ferme ---
    await ouvrirParLeFond(page, "Frontia");
    await ouvrirParLeFond(page, "Jarvis");
    d = await lireDock(page);
    check(slugs(d) === "vigie,claudette,frontia,jarvis", `quatre fiches cote a cote (${slugs(d)})`);
    check(d?.fiches.filter((f) => !f.lue).every((f) => f.bande === "large"), "a 1440, les trois bandes gardent leur message");
    await ouvrirParLeFond(page, "Vera");
    d = await lireDock(page);
    check(slugs(d) === "claudette,frontia,jarvis,vera" && d.lue === "vera", `la cinquieme ferme la plus ancienne (${slugs(d)})`);
    check(await attendreSorties(page), "la fiche ecartee quitte le DOM a la fin de sa sortie");

    // --- rouvrir une fiche ouverte la signale au lieu de la doubler ---
    await page.click(`[data-surface="accueil"] button:has-text('Claudette')`, { position: { x: 40, y: 12 } });
    const flash = await page.evaluate(() => document.querySelector('[data-fiche="claudette"]')?.hasAttribute("data-flash") ?? false);
    d = await lireDock(page);
    check(d?.fiches.length === 4 && d.lue === "claudette" && flash, `rouvrir Claudette la deplie et la signale, sans doublon (${slugs(d)}, signal ${flash})`);

    // --- la poignee, souris puis clavier ---
    const g = await page.$eval("[data-poignee]", (e) => {
      const r = e.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await page.mouse.move(g.x, g.y);
    await page.mouse.down();
    await page.mouse.move(g.x - 120, g.y, { steps: 6 });
    await page.mouse.up();
    await settle(page, { extraMs: 200 });
    d = await lireDock(page);
    const lueApres = d?.fiches.find((f) => f.lue)?.largeur ?? 0;
    check(Math.abs(lueApres - 600) <= 2, `POIGNEE : tiree de 120 px, la fiche lue passe a ${lueApres} px`);
    await page.focus("[data-poignee]");
    await page.keyboard.press("ArrowLeft");
    await settle(page, { extraMs: 100 });
    const auClavier = (await lireDock(page))?.fiches.find((f) => f.lue)?.largeur ?? 0;
    check(auClavier === lueApres + 16, `POIGNEE au clavier : fleche gauche = +16 px (${auClavier})`);

    // --- persistance par espace de travail ---
    const memoire = await page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith("berlioz.apanel:")).map((k) => [k, localStorage.getItem(k)]),
    );
    check(memoire.length === 1 && memoire[0][0].includes(WS), `PERSISTANCE : une cle par espace de travail (${memoire.map((m) => m[0]).join(" ; ")})`);
    const avant = await lireDock(page);
    await page.reload();
    await page.waitForFunction(() => document.querySelector('[data-surface="panneau-agent"]') !== null, null, { timeout: 20_000 });
    await settle(page, { extraMs: 300 });
    const apres = await lireDock(page);
    check(
      slugs(apres) === slugs(avant) && apres.lue === avant.lue && apres.fiches.find((f) => f.lue)?.largeur === auClavier,
      `PERSISTANCE : au rechargement, memes fiches, meme fiche lue, meme largeur (${slugs(apres)}, ${apres?.lue}, ${apres?.fiches.find((f) => f.lue)?.largeur})`,
    );

    // --- Echap et Fermer ---
    await page.keyboard.press("Escape");
    await settle(page, { extraMs: 300 });
    d = await lireDock(page);
    check(d?.fiches.length === 3 && !d.fiches.some((f) => f.slug === "claudette") && d.lue === "vera", `ECHAP ferme la fiche lue, la lecture passe a la derniere ouverte (${slugs(d)}, lue ${d?.lue})`);
    check(await attendreSorties(page), "ECHAP : la fiche fermee quitte le DOM a la fin de sa sortie");
    await page.click('[data-fiche="vera"] button[aria-label="Fermer"]');
    await settle(page, { extraMs: 300 });
    d = await lireDock(page);
    check(slugs(d) === "frontia,jarvis" && d.lue === "jarvis", `FERMER ferme sa fiche (${slugs(d)}, lue ${d?.lue})`);
    check(await attendreSorties(page), "FERMER : la fiche fermee quitte le DOM a la fin de sa sortie");

    // --- 1024 x 700, puis 2560 ---
    await ouvrirParLeFond(page, "Vigie");
    await ouvrirParLeFond(page, "Claudette");
    await page.setViewportSize({ width: 1024, height: 700 });
    await settle(page, { extraMs: 400 });
    d = await lireDock(page);
    const etroit = await page.evaluate(() => {
      const lue = document.querySelector('[data-fiche][data-lue="oui"]');
      const rf = lue.getBoundingClientRect();
      const actions = [...lue.querySelectorAll('[data-surface="agent-entete-actions"] button')].map((b) => {
        const r = b.getBoundingClientRect();
        return { txt: b.textContent.trim(), dedans: r.width > 0 && r.left >= rf.left - 1 && r.right <= rf.right + 1 };
      });
      const main = lue.querySelector('[data-surface="conversation-agent"]');
      const debords = [...(main?.children ?? [])]
        .map((c) => ({
          c: c.getAttribute("data-surface") ?? (c.hasAttribute("data-fiche-tete") ? "entete" : `${c.tagName.toLowerCase()}.${String(c.className).split(" ")[0]}`),
          de: c.scrollWidth - c.clientWidth,
        }))
        .filter((x) => x.de > 1);
      return { actions, debords, page: document.documentElement.scrollWidth };
    });
    check(d?.fiches.length === 4 && d.fiches.filter((f) => !f.lue).every((f) => f.bande === "compacte"), `1024 : les bandes perdent leur message d'abord (${d?.fiches.map((f) => f.bande ?? "lue").join(",")})`);
    check((d?.fiches.find((f) => f.lue)?.largeur ?? 0) >= 380 && (d?.largeur ?? 9999) <= 1024 - 260, `1024 : la fiche lue garde au moins 380 px et 260 px de fond restent vus (dock ${d?.largeur})`);
    check(etroit.page <= 1024, `1024 : la page ne deborde pas (${etroit.page} px)`);
    // TROIS gestes sur un vivant depuis l'ordre 2053 (Mettre en pause, Reglages, Fermer) :
    // Arreter est descendu dans les Reglages. Le compte est exact, pas un plancher -
    // un plancher a 4 rougissait a tort au premier run du 15/09, un plancher plus bas
    // laisserait passer un geste disparu.
    check(etroit.actions.length === 3 && etroit.actions.every((a) => a.dedans), `1024 : chaque geste de l'en-tete reste dans sa fiche (${etroit.actions.map((a) => `${a.txt}${a.dedans ? "" : " HORS"}`).join(", ")})`);
    check(etroit.debords.length === 0, `1024 : aucun bloc de la fiche ne deborde (${JSON.stringify(etroit.debords)})`);
    await page.screenshot({ path: path.join(OUT, "dock-1024x700-quatre.png") });

    await page.setViewportSize({ width: 2560, height: 1440 });
    await settle(page, { extraMs: 400 });
    d = await lireDock(page);
    check(d?.fiches.filter((f) => !f.lue).every((f) => f.bande === "large"), "2560 : les bandes reprennent leur message");
    await page.screenshot({ path: path.join(OUT, "dock-2560-quatre.png") });
    await page.setViewportSize({ width: 1440, height: 900 });

    // --- changer d'onglet ferme le dock (regle du 26/07, gardee) ---
    await ongletHaut(page, "Planning");
    await settle(page, { extraMs: 450 });
    const ferme = await page.evaluate(() => ({
      surface: !!document.querySelector('[data-surface="panneau-agent"]'),
      fiches: document.querySelectorAll("[data-fiche]").length,
      memoire: Object.keys(localStorage).filter((k) => k.startsWith("berlioz.apanel:")).map((k) => JSON.parse(localStorage.getItem(k)).agents.length),
    }));
    check(!ferme.surface && ferme.fiches === 0 && ferme.memoire.every((n) => n === 0), `changer d'onglet ferme le dock et l'oublie (${JSON.stringify(ferme)})`);

    check(erreurs.length === 0, `page A : 0 erreur console (${erreurs.length})`);
    if (erreurs.length) console.error(erreurs);
  } finally {
    await s.close();
  }
}

// ==========================================================================
// PAGE C - TEMOIN du repli : sous `repli-demonte-la-fiche`, le fil doit se perdre
// ==========================================================================
{
  const { s, page, erreurs } = await nouvellePage({ initStorage: { "roster:ui-sabotage": "repli-demonte-la-fiche" } });
  try {
    const r = await scenarioRepli(page);
    check(r.course > 300, `temoin, decor valide : le fil deborde (${r.course} px)`);
    check(r.replie?.fiches.find((f) => f.slug === "claudette")?.bande === "large", "temoin : Claudette est bien repliee en bande");
    check(!r.survie.noeud, "TEMOIN : sous repli-demonte-la-fiche, le noeud du fil est REMPLACE - le check du noeud rougit");
    check(r.survie.brouillon !== BROUILLON, `TEMOIN : sous le levier, le brouillon est PERDU ("${r.survie.brouillon ?? ""}") - le check du brouillon rougit`);
    // La position, elle, est aussi gardee par la memoire de lecture de
    // Conversation.tsx (`positionsLecture`, par agent) : sous ce levier elle
    // survit quand meme. C'est une double garde, pas un trou du levier.
    check((r.survie.scrollTop ?? 9999) <= 64, `sous le levier la position survit par la memoire de Conversation (${r.survie.scrollTop}) : double garde, nommee`);
    check(erreurs.length === 0, `page temoin repli : 0 erreur console (${erreurs.length})`);
    if (erreurs.length) console.error(erreurs);
  } finally {
    await s.close();
  }
}

// ==========================================================================
// PAGE B - l'en-tete et l'ecran d'etat : cycle de vie et transitions, mouvement NON reduit
// ==========================================================================
{
  const { s, page, erreurs } = await nouvellePage({ reducedMotion: "no-preference" });
  try {
    await ouvrirAgent(page, "Vigie");
    await settle(page, { extraMs: 500 });
    const anime = await page.evaluate(() => getComputedStyle(document.querySelector('[data-surface="panneau-agent"]')).transitionProperty);
    check(/transform/.test(anime), `le dock glisse (transition : ${anime})`);
    await page.evaluate(() => {
      window.__transitions = [];
      new MutationObserver((ms) => {
        for (const m of ms) {
          const v = m.target.getAttribute?.("data-transition");
          if (v) window.__transitions.push(v);
        }
      }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-transition"] });
    });
    const geste = (action) =>
      page.evaluate((a) => {
        const b = document.querySelector(`[data-fiche="vigie"] [data-action="${a}"]`);
        return b ? { actif: !b.disabled, titre: b.getAttribute("title") ?? "" } : null;
      }, action);
    const puce = () => page.evaluate(() => document.querySelector('[data-fiche="vigie"] [data-surface="agent-entete-actions"]')?.closest("[data-fiche-tete]")?.querySelector("[data-etat]")?.getAttribute("data-etat") ?? null);
    const attendreGeste = (action) =>
      page
        .waitForFunction((a) => {
          const b = document.querySelector(`[data-fiche="vigie"] [data-action="${a}"]`);
          return b && !b.disabled;
        }, action, { timeout: 12_000 })
        .then(() => true)
        .catch(() => false);

    /** Les boutons de l'en-tete, dans l'ordre : leur verbe, ou "fermer". */
    const entete = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('[data-fiche="vigie"] [data-surface="agent-entete-actions"] button')].map(
          (b) => b.getAttribute("data-action") ?? (b.hasAttribute("data-fermer") ? "fermer" : b.textContent.trim()),
        ),
      );
    /** L'ecran d'etat du corps : son etat, son texte, sa ligne d'heure, son geste. */
    const ecran = () =>
      page.evaluate(() => {
        const e = document.querySelector('[data-fiche="vigie"] [data-ecran-etat]');
        if (!e) return null;
        const h = e.querySelector("[data-heure-etat]");
        const b = e.querySelector("button[data-action]");
        return {
          etat: e.getAttribute("data-ecran-etat"),
          // textContent et non innerText : innerText rend le `text-transform` (le titre
          // sort en capitales), et le check du titre rougissait a tort au premier run.
          texte: e.textContent.replace(/\s+/g, " "),
          heure: h?.textContent.trim() ?? null,
          creux: !!h?.querySelector(".rk-nm-creux"),
          geste: b?.getAttribute("data-action") ?? null,
          libelle: b?.textContent.trim() ?? null,
        };
      });
    const attendreEcran = (etat) =>
      page
        .waitForFunction((x) => document.querySelector('[data-fiche="vigie"] [data-ecran-etat]')?.getAttribute("data-ecran-etat") === x, etat, { timeout: 12_000 })
        .then(() => true)
        .catch(() => false);
    const texteDePuce = () => page.evaluate(() => document.querySelector('[data-fiche="vigie"] [data-fiche-tete] [data-etat]')?.textContent.trim() ?? null);
    /** Reglages > Moteur : le bouton Arreter et sa raison ecrite. */
    const ouvrirMoteur = async () => {
      await page.click('[data-fiche="vigie"] [data-action="reglages"]');
      await page.click('[data-fiche="vigie"] button[role="tab"][data-onglet="moteur"]');
      await page.waitForSelector('[data-fiche="vigie"] [data-surface="reglages-agent"] [data-action="arreter"]', { timeout: 10_000 });
      return page.evaluate(() => {
        const b = document.querySelector('[data-fiche="vigie"] [data-surface="reglages-agent"] [data-action="arreter"]');
        return { actif: !b.disabled, raison: document.querySelector('[data-fiche="vigie"] [data-raison-arret]')?.textContent.trim() ?? null };
      });
    };
    const fermerReglages = () => page.click('[data-fiche="vigie"] [data-action="reglages"]');
    const HEURE = /^En pause à\s*\d\d:\d\d$/;
    // La page B tourne mouvement NON reduit : l'ecran d'etat entre en fondu (`rk-fade`).
    // Premier run du 15/09 : la photo prise sitot l'ecran atteint montrait le texte et le
    // bouton a moitie estompes. Une capture prise en plein fondu peut cacher un vrai
    // defaut : on attend que le rendu soit pose.
    const photoFiche = async (nom) => {
      await settle(page, { extraMs: 400 });
      await page.screenshot({ path: path.join(OUT, nom), clip: await page.$eval('[data-fiche="vigie"]', (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; }) });
    };

    // --- VIVANT : un seul geste de cycle, "Mettre en pause" ---
    const pause = await geste("endormir");
    const libellePause = await page.$eval('[data-fiche="vigie"] [data-action="endormir"]', (b) => b.textContent.trim());
    check(pause?.actif && libellePause === "Mettre en pause" && /^Mettre en pause/.test(pause.titre), `VIVANT : "Mettre en pause" est offert ("${libellePause}", "${pause?.titre}")`);
    const enteteVivant = await entete();
    check(enteteVivant.join(",") === "endormir,reglages,fermer", `VIVANT : l'en-tete porte Mettre en pause, Reglages, Fermer, et plus Arreter (${enteteVivant.join(",")})`);
    check((await puce()) === "idle", `VIVANT : la puce dit au repos (${await puce()})`);

    // --- PAUSE PAR ENDORMISSEMENT ---
    await page.click('[data-fiche="vigie"] [data-action="endormir"]');
    check(await attendreEcran("pause"), "PAUSE : l'ecran d'etat dit la pause");
    let e = await ecran();
    const entetePause = await entete();
    check(entetePause.join(",") === "reglages,fermer", `PAUSE : l'en-tete ne garde que Reglages et Fermer, aucun geste de reprise en double (${entetePause.join(",")})`);
    check(/Vigie est en pause/.test(e.texte) && /Mémoire et conversation conservées\./.test(e.texte) && !/Démarré/.test(e.texte), `PAUSE : titre et ligne de memoire, plus de "Démarré" ("${e.texte}")`);
    check(e.geste === "reprendre" && e.libelle === "Reprendre Vigie", `PAUSE : le seul geste est "Reprendre Vigie" (${e.geste} / ${e.libelle})`);
    check(HEURE.test(e.heure ?? "") && !e.creux, `PAUSE : heure MESUREE, stopped_at stampe a la sortie ("${e.heure}")`);
    check((await puce()) === "endormi" && (await texteDePuce()) === "En pause", `PAUSE : la puce dit "${await texteDePuce()}", sa cle reste endormi (${await puce()})`);
    await photoFiche("entete-endormi.png");

    // --- ARRETER DANS REGLAGES > MOTEUR : desactive sur un endormi, raison ecrite ---
    const arretEndormi = await ouvrirMoteur();
    check(!arretEndormi.actif && /Reprenez-le/.test(arretEndormi.raison ?? ""), `REGLAGES > MOTEUR : Arreter desactive sur un agent en pause, raison ecrite ("${arretEndormi.raison}")`);
    await fermerReglages();

    // --- REPRENDRE, par le seul geste du corps ---
    await page.click('[data-fiche="vigie"] [data-ecran-etat] [data-action="reprendre"]');
    check(await attendreGeste("endormir"), "REPRENDRE : le gros bouton reveille l'agent, Mettre en pause revient");

    // --- ARRETER DEPUIS LES REGLAGES : un arret se lit aussi en pause ---
    const arretVivant = await ouvrirMoteur();
    check(arretVivant.actif && arretVivant.raison === null, `REGLAGES > MOTEUR : Arreter est offert sur un vivant, sans raison (${JSON.stringify(arretVivant)})`);
    await page.click('[data-fiche="vigie"] [data-surface="reglages-agent"] [data-action="arreter"]');
    await fermerReglages();
    check(await attendreEcran("pause"), "ARRET : l'agent coupe se lit en pause");
    e = await ecran();
    check((await puce()) === "stopped" && (await texteDePuce()) === "En pause" && e.libelle === "Reprendre Vigie" && HEURE.test(e.heure ?? ""), `ARRET : puce "${await texteDePuce()}" (cle ${await puce()}), "${e.libelle}", "${e.heure}"`);
    await photoFiche("entete-arrete.png");

    await page.click('[data-fiche="vigie"] [data-ecran-etat] [data-action="reprendre"]');
    check(await attendreGeste("endormir"), "REPRENDRE apres un arret : l'agent repart");

    const vues = await page.evaluate(() => window.__transitions);
    check(vues.filter((v) => v === "debranche").length >= 2 && vues.filter((v) => v === "rebranche").length >= 2, `TRANSITIONS de la flotte : debranche a la pause et a l'arret, rebranche aux deux reprises (${vues.join(",")})`);

    // On le remet en pause (endormi) pour la mesure moteur ci-dessous, faite page fermee.
    await page.click('[data-fiche="vigie"] [data-action="endormir"]');
    check(await attendreEcran("pause"), "Vigie remise en pause pour la mesure moteur");
    check(erreurs.length === 0, `page B : 0 erreur console (${erreurs.length})`);
    if (erreurs.length) console.error(erreurs);
  } finally {
    await s.close();
  }
}

// ==========================================================================
// MESURE MOTEUR, page fermee : un agent.stop sur un endormi ne l'arrete pas
// ==========================================================================
{
  await rpc("agent.stop", { agent: "vigie" });
  await rpc("bus.publish", { envelope: { from: "envoyeur", to: "vigie", type: "info", payload: { text: "reveille-toi" } } });
  const reveille = await attendreStatut("vigie", "idle", 10_000);
  check(
    reveille,
    reveille
      ? "MANQUE MOTEUR MESURE : apres agent.stop, l'endormi se reveille quand meme au premier message - Arreter n'a pas de sens sur lui, le bouton desactive dit vrai"
      : "l'endormi ne s'est PAS reveille apres agent.stop : le moteur sait l'arreter, la raison du bouton desactive est fausse",
  );
}

// ==========================================================================
// PAGE D - L'HEURE SANS MESURE (ordre 2053). Frontia n'a jamais demarre : aucun
// stopped_at. Honnete, "En pause à" et le creux ; sous `pause-heure-de-rendu`, une
// heure de rendu apparait, et le temoin EXIGE qu'elle apparaisse.
//
// (L'ancienne page D, temoin de `endormi-comme-arrete` "l'en-tete offre Relancer a
// un endormi", est retiree avec la distinction qu'elle testait : l'en-tete n'offre
// plus de geste de reprise. Le levier a change de sens, voir endormir-ui.verif.mjs.)
// ==========================================================================
{
  const { s, page, erreurs } = await nouvellePage();
  const lireHeure = () =>
    page
      .waitForFunction(() => {
        const h = document.querySelector('[data-fiche="frontia"] [data-heure-etat]');
        return h ? { texte: h.textContent.trim(), creux: !!h.querySelector(".rk-nm-creux") } : null;
      }, null, { timeout: 12_000 })
      .then((h) => h.jsonValue())
      .catch(() => null);
  try {
    await ouvrirAgent(page, "Frontia");
    const honnete = await lireHeure();
    check(!!honnete && honnete.creux && honnete.texte === "En pause à", `SANS MESURE : "En pause à" et le creux, jamais une heure (${JSON.stringify(honnete)})`);
    await page.screenshot({ path: path.join(OUT, "ecran-pause-non-mesure.png"), clip: await page.$eval('[data-fiche="frontia"]', (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; }) });

    // Le levier est lu au CHARGEMENT du module (uiSabotage.ts) : on le pose, puis on
    // recharge la MEME page. Deux pages successives (premier run du 15/09) laissaient
    // le pont sans client plus de 10 s, et son watchdog arretait le moteur : la page
    // temoin n'a alors rien mesure (VERDICT INCOMPLET).
    await page.evaluate(() => localStorage.setItem("roster:ui-sabotage", "pause-heure-de-rendu"));
    await gotoWithRetry(page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
    if (!(await page.$('[data-fiche="frontia"]'))) await ouvrirAgent(page, "Frontia");
    const sabote = await lireHeure();
    const actif = await page.evaluate(() => localStorage.getItem("roster:ui-sabotage"));
    check(
      actif === "pause-heure-de-rendu" && !!sabote && !sabote.creux && /\d\d:\d\d/.test(sabote.texte),
      `TEMOIN : sous pause-heure-de-rendu (${actif}), une heure de rendu apparait ("${sabote?.texte}") - le check SANS MESURE rougit`,
    );
    check(erreurs.length === 0, `page D : 0 erreur console (${erreurs.length})`);
    if (erreurs.length) console.error(erreurs);
  } finally {
    await s.close();
  }
}

// ==========================================================================
// PAGE E - L'AVATAR D'UN AGENT EN PAUSE, le meme sur toutes ses surfaces (micro-fix de
// l'ordre 2053, 16/09). Frontia n'a jamais demarre : elle est en pause. Son avatar doit
// porter filet PLEIN, opacite .7 et gris sur l'ecran d'etat, l'en-tete de fiche, la ligne
// de flotte et la bande du dock - lu dans le style CALCULE du cadre (`data-avatar-cadre`),
// jamais dans l'etat demande. Avant le fix (main 7361161) : tirets et .45 sur les trois
// premieres, pause sur la flotte seule.
// Controle positif, meme page : l'en-tete de Claudette, vivante, se lit a opacite 1.
// TEMOIN apres rechargement sous `avatar-pause-dessine-disponible` : chaque surface de
// Frontia doit passer a opacite 1. Le levier est injecte PAR SURFACE (etat-avatar.mjs) :
// une surface qui ne passerait pas par la regle resterait en pause, et rougirait ici.
// Page a part : la page D replie et recharge pour son propre temoin (heure).
// ==========================================================================
{
  const { s, page, erreurs } = await nouvellePage();
  const FRONTIA = {
    "ecran d'etat": '[data-fiche="frontia"] [data-ecran-etat] [data-avatar-cadre]',
    "en-tete de fiche": '[data-fiche="frontia"] [data-fiche-tete] [data-avatar-cadre]',
    "ligne de flotte": '[data-flotte] [data-agent="frontia"] [data-avatar-cadre]',
  };
  const BANDE = '[data-fiche="frontia"] [data-bande] [data-avatar-cadre]';
  const cadre = (sel) =>
    page.evaluate((q) => {
      const e = document.querySelector(q);
      if (!e) return null;
      const c = getComputedStyle(e);
      return { bord: c.borderTopStyle, opacite: c.opacity, filtre: c.filter };
    }, sel);
  const enPause = (c) => !!c && c.bord === "solid" && c.opacite === "0.7" && /grayscale\(1\)/.test(c.filtre);
  const dit = (c) => (c ? `${c.bord} / ${c.opacite} / ${c.filtre}` : "absent");
  /** Frontia DEPLIEE : ses trois surfaces, puis repliee sous Claudette : sa bande. */
  const lireFrontia = async () => {
    if (await page.$(BANDE)) {
      await page.click('[data-surface="panneau-agent"] button[aria-label="Frontia"]');
      await settle(page, { extraMs: 300 });
    }
    if (!(await page.$('[data-fiche="frontia"] [data-ecran-etat]'))) await ouvrirAgent(page, "Frontia");
    await page.waitForSelector(FRONTIA["ecran d'etat"], { timeout: 12_000 }).catch(() => null);
    await settle(page, { extraMs: 200 });
    const lu = {};
    for (const [nom, sel] of Object.entries(FRONTIA)) lu[nom] = await cadre(sel);
    await ouvrirParLeFond(page, "Claudette");
    await page.waitForSelector(BANDE, { timeout: 8_000 }).catch(() => null);
    lu["bande du dock"] = await cadre(BANDE);
    lu.controle = await cadre('[data-fiche="claudette"] [data-fiche-tete] [data-avatar-cadre]');
    return lu;
  };
  try {
    const honnete = await lireFrontia();
    check(
      !!honnete.controle && honnete.controle.opacite === "1" && honnete.controle.bord === "solid",
      `AVATAR, controle positif : l'en-tete de Claudette vivante se lit plein, a opacite 1 (${dit(honnete.controle)})`,
    );
    for (const nom of [...Object.keys(FRONTIA), "bande du dock"]) {
      check(enPause(honnete[nom]), `AVATAR EN PAUSE, ${nom} : filet plein, opacite .7, gris (${dit(honnete[nom])})`);
    }

    await page.evaluate(() => localStorage.setItem("roster:ui-sabotage", "avatar-pause-dessine-disponible"));
    await gotoWithRetry(page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
    await settle(page, { extraMs: 300 });
    const sabote = await lireFrontia();
    const actif = await page.evaluate(() => localStorage.getItem("roster:ui-sabotage"));
    for (const nom of [...Object.keys(FRONTIA), "bande du dock"]) {
      const c = sabote[nom];
      check(
        actif === "avatar-pause-dessine-disponible" && !!c && c.opacite === "1" && !enPause(c),
        `TEMOIN : sous avatar-pause-dessine-disponible, ${nom} de Frontia se dessine disponible (${dit(c)}) - son check rougit`,
      );
    }
    check(erreurs.length === 0, `page E : 0 erreur console (${erreurs.length})`);
    if (erreurs.length) console.error(erreurs);
  } finally {
    await s.close();
  }
}

await srv.stop?.();
pont.arreter();
done();
