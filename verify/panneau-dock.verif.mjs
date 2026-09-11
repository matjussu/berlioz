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
//   - L'EN-TETE : endormir, reveiller, arreter, relancer ; Endormi et Arrete
//     distincts dans la puce ET dans le geste ; un geste sans objet desactive
//     avec sa raison ; les transitions de la flotte, coupees sous mouvement
//     reduit. Levier `endormi-comme-arrete` (existant), temoin rouge exige.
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

const pont = await demarrerPontDeTest({ workspace: WS, env: { ROSTER_CHILD_PATH: ENFANT } });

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
    const fond = await page.evaluate(() => {
      const f = document.querySelector("[data-fond]");
      const dock = document.querySelector('[data-surface="panneau-agent"]');
      const sous = document.elementFromPoint(160, 420);
      return {
        decale: f?.hasAttribute("data-decale") ?? false,
        left: f ? getComputedStyle(f).left : null,
        ombre: dock ? getComputedStyle(dock).boxShadow : null,
        voile: !!document.querySelector('[data-surface="panneau-agent"] button[aria-label="Fermer le panneau"]'),
        sousLePointeur: sous?.closest("[data-surface]")?.getAttribute("data-surface") ?? null,
      };
    });
    check(fond.decale && fond.left === "-26px", `FOND 1w : le fond glisse de 26 px (${fond.left})`);
    check(!!fond.ombre && fond.ombre !== "none", `FOND 1w : le dock porte l'ombre dure (${fond.ombre})`);
    check(!fond.voile, "FOND 1w : plus de voile qui ferme au clic");
    check(fond.sousLePointeur === "accueil", `FOND 1w : a gauche du dock, le pointeur tombe sur l'accueil (${fond.sousLePointeur})`);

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
    check(etroit.actions.length >= 4 && etroit.actions.every((a) => a.dedans), `1024 : chaque geste de l'en-tete reste dans sa fiche (${etroit.actions.map((a) => `${a.txt}${a.dedans ? "" : " HORS"}`).join(", ")})`);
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
// PAGE B - l'en-tete : cycle de vie et transitions, mouvement NON reduit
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

    check((await geste("endormir"))?.actif && (await geste("arreter"))?.actif, "VIVANT : Endormir et Arreter sont offerts");
    check((await puce()) === "idle", `VIVANT : la puce dit au repos (${await puce()})`);

    await page.click('[data-fiche="vigie"] [data-action="endormir"]');
    check(await attendreGeste("reveiller"), "ENDORMI : l'en-tete offre Reveiller");
    const arretEndormi = await geste("arreter");
    check((await puce()) === "endormi", `ENDORMI : la puce dit endormi, pas arrete (${await puce()})`);
    check(arretEndormi && !arretEndormi.actif && /Réveillez-le/.test(arretEndormi.titre), `ENDORMI : Arreter est desactive et dit pourquoi ("${arretEndormi?.titre}")`);
    await page.screenshot({ path: path.join(OUT, "entete-endormi.png"), clip: await page.$eval('[data-fiche="vigie"]', (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: 160 }; }) });

    await page.click('[data-fiche="vigie"] [data-action="reveiller"]');
    check(await attendreGeste("endormir"), "REVEIL : Reveiller relance l'agent, Endormir revient");

    await page.click('[data-fiche="vigie"] [data-action="arreter"]');
    check(await attendreGeste("relancer"), "ARRET : l'en-tete offre Relancer");
    const arretArrete = await geste("arreter");
    check((await puce()) === "stopped", `ARRETE : la puce dit arrete (${await puce()})`);
    check(arretArrete && !arretArrete.actif && /déjà arrêté/.test(arretArrete.titre), `ARRETE : Arreter est desactive ("${arretArrete?.titre}")`);
    await page.screenshot({ path: path.join(OUT, "entete-arrete.png"), clip: await page.$eval('[data-fiche="vigie"]', (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: 160 }; }) });

    await page.click('[data-fiche="vigie"] [data-action="relancer"]');
    check(await attendreGeste("endormir"), "RELANCE depuis l'en-tete : l'agent repart");

    const vues = await page.evaluate(() => window.__transitions);
    check(vues.filter((v) => v === "debranche").length >= 2 && vues.filter((v) => v === "rebranche").length >= 2, `TRANSITIONS de la flotte : debranche a l'endormi et a l'arret, rebranche au reveil et a la relance (${vues.join(",")})`);

    // On le rendort pour la mesure moteur ci-dessous, faite page fermee.
    await page.click('[data-fiche="vigie"] [data-action="endormir"]');
    check(await attendreGeste("reveiller"), "Vigie rendormie pour la mesure moteur");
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
// PAGE D - TEMOIN de l'en-tete : sous `endormi-comme-arrete`, l'endormi se voit offrir Relancer
// ==========================================================================
{
  const { s, page, erreurs } = await nouvellePage({ initStorage: { "roster:ui-sabotage": "endormi-comme-arrete" } });
  try {
    await ouvrirAgent(page, "Vigie");
    await page.click('[data-fiche="vigie"] [data-action="endormir"]');
    const vu = await page
      .waitForFunction(() => document.querySelector('[data-fiche="vigie"] [data-action="relancer"], [data-fiche="vigie"] [data-action="reveiller"]')?.getAttribute("data-action"), null, { timeout: 12_000 })
      .then((h) => h.jsonValue())
      .catch(() => null);
    check(vu === "relancer", `TEMOIN : sous endormi-comme-arrete, l'en-tete offre "${vu}" a un endormi - le check ENDORMI rougit`);
    check(erreurs.length === 0, `page temoin en-tete : 0 erreur console (${erreurs.length})`);
    if (erreurs.length) console.error(erreurs);
  } finally {
    await s.close();
  }
}

await srv.stop?.();
pont.arreter();
done();
