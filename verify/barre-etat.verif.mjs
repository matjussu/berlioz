// VECTEUR DE LA BARRE D'ETAT 1n ET DU DETAIL DU CONTEXTE 1q + 1r (refonte V7, lot 2c).
//
// Ce qu'il protege, dans l'ordre de l'ordre du 11/09 et du go du 2c :
//   - LA BARRE 1n : contexte et modele TOUJOURS, chacun MESURE ou NON MESURE - le
//     non mesure est le creux du systeme, jamais 0 ni vide ; plan, sous-agents et
//     canal SEULEMENT quand ils ont quelque chose a dire (ordre 2026-09-15-2053,
//     sous-lot B : zero sous-agent et canal absent se taisent) ;
//   - LE MODELE REEL, identifiant complet dans le texte ;
//   - PLUS DE CELLULE TOUR, meme pendant un tour : sa duree en direct est dans le
//     fil (ActiviteEnCours.tsx), et elle y avance ;
//   - UNE LIGNE A 480 PX (l'interim du 2a en faisait deux ou trois) ;
//   - LE DETAIL 1q + 1r : damier de 50 cases (une case = fenetre / 50), legende,
//     compteurs avec cache lu et cache cree SEPARES, cout cumule ; il s'ouvre
//     et se ferme au meme geste, a Echap (sans fermer la fiche), au clic ailleurs ;
//   - L'OUTIL EN ATTENTE D'ACCORD, que la cellule Outil de juillet disait et
//     que la barre 1n n'a plus : la ligne "Attend votre accord" du fil le nomme,
//     la cellule contexte dit la pause, et la barre tient encore sur une ligne ;
//   - LES GARANTIES sous leur levier, dans le meme run : `barre-non-mesure-comme-zero`
//     (temoin deplace sur le modele au sous-lot B), `barre-masque-le-rempli` (neuf)
//     et `cache-lu-cree-confondus` doivent rougir.
//
// DECOR : la doublure rend, sur demande (BERLIOZ_CHILD_MESURES), un `result`
// porteur de compteurs et le contexte mesure (message `contexte-usage`), aux
// formats exacts du SDK ; et un tour long sur marqueur pour le tour en direct.
// ZERO QUOTA.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startPreview, launchPage, makeCheck, gotoWithRetry, settle } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ouvrirAgent } from "./portes.mjs";
import { CAPTURE_SOCKET, parLaPage, suivreTrames } from "./socket-page.mjs";

const { check, done } = makeCheck();
const OUT = "verify/captures/barre";
fs.mkdirSync(OUT, { recursive: true });
const WS = path.join(os.tmpdir(), "berlioz-barre-etat");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

const TOUR_LONG = "[tour long]";
const pont = await demarrerPontDeTest({
  workspace: WS,
  env: {
    ROSTER_CHILD_PATH: path.resolve("sidecar/test/berlioz-child.mjs"),
    BERLIOZ_CHILD_MESURES: "1",
    BERLIOZ_CHILD_TOUR_LONG_SI: TOUR_LONG,
    BERLIOZ_CHILD_TOUR_LONG_MS: "3000",
  },
});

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

await rpc("agent.create", { slug: "vigie", name: "Vigie", allowed_tools: ["Read"], claude_md: "# Vigie\n" });
await rpc("agent.start", { agent: "vigie" });
check(await attendreStatut("vigie", "idle"), "decor : Vigie tourne (au repos)");

const srv = await startPreview({ command: pont.viteCommand() });
const FICHE = '[data-fiche="vigie"]';

/** Les cellules de la barre, lues a l'ecran. */
const lireBarre = (page) =>
  page.evaluate((f) => {
    const barre = document.querySelector(`${f} [data-barre-etat]`);
    if (!barre) return null;
    const cellules = [...barre.querySelectorAll("[data-cellule]")];
    const r = barre.getBoundingClientRect();
    return {
      cellules: Object.fromEntries(
        cellules.map((c) => [
          c.getAttribute("data-cellule"),
          {
            etat: c.getAttribute("data-etat"),
            texte: c.querySelector(".rk-cellule-v")?.textContent.trim() ?? "",
            creux: !!c.querySelector(".rk-nm-creux"),
            top: Math.round(c.getBoundingClientRect().top),
          },
        ]),
      ),
      hauteur: Math.round(r.height),
      deborde: barre.scrollWidth - barre.clientWidth,
    };
  }, FICHE);

async function nouvellePage({ initStorage = null } = {}) {
  const s = await launchPage({ device: "desktop", reducedMotion: "reduce", ...(initStorage ? { initStorage } : {}) });
  // Pont mono-client : pendant la page, les gestes au moteur passent par SA socket.
  await s.page.addInitScript(CAPTURE_SOCKET);
  const trames = suivreTrames(s.page);
  const erreurs = [];
  s.page.on("console", (m) => m.type() === "error" && erreurs.push(m.text()));
  s.page.on("pageerror", (e) => erreurs.push(String(e)));
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  await ouvrirAgent(s.page, "Vigie");
  await s.page.waitForFunction((f) => !!document.querySelector(`${f} [data-barre-etat]`), FICHE, { timeout: 15_000 });
  return { s, page: s.page, erreurs, trames };
}
const envoyer = async (page, texte) => {
  await page.fill(`${FICHE} textarea`, texte);
  await page.click(`${FICHE} button[aria-label='Envoyer']`);
};
const attendreMesure = (page) =>
  page
    .waitForFunction((f) => document.querySelector(`${f} [data-cellule="contexte"]`)?.getAttribute("data-etat") === "mesure", FICHE, { timeout: 20_000 })
    .then(() => true)
    .catch(() => false);
/** Le detail ouvert : tient-il dans la fiche, son titre est-il visible, reste-t-il a defiler (et le peut-on). */
const cadreDetail = (page) =>
  page.evaluate((f) => {
    const fiche = document.querySelector(f).getBoundingClientRect();
    const d = document.querySelector(`${f} [data-surface="contexte-detail"]`);
    const r = d.getBoundingClientRect();
    const t = d.querySelector(".rk-detail-titre").getBoundingClientRect();
    const barre = document.querySelector(`${f} [data-barre-etat]`).getBoundingClientRect();
    const reste = d.scrollHeight - d.clientHeight;
    const defilable = getComputedStyle(d).overflowY === "auto";
    return {
      visible: r.top >= fiche.top && t.top >= r.top && t.bottom <= r.bottom && d.scrollTop === 0 && (reste <= 0 || defilable),
      dit: `detail ${Math.round(r.top)}-${Math.round(r.bottom)}, titre ${Math.round(t.top)}, fiche des ${Math.round(fiche.top)}, reste a defiler ${reste} px${reste > 0 ? (defilable ? ", defilable" : ", NON defilable") : ""}`,
      clip: { x: r.left, y: r.top - 2, width: r.width, height: barre.bottom - r.top + 4 },
    };
  }, FICHE);

// ==========================================================================
// TEMOIN barre-non-mesure-comme-zero : JOUE AVANT LA PAGE A, sur un moteur ou aucun tour n'a eu lieu
// ==========================================================================
{
  const { s, page, erreurs } = await nouvellePage({ initStorage: { "roster:ui-sabotage": "barre-non-mesure-comme-zero" } });
  try {
    // TEMOIN DEPLACE (sous-lot B) : il lisait la cellule canal de Vigie, qui n'a pas de canal. Cette cellule se tait
    // desormais : le temoin serait devenu aveugle. Il lit le MODELE, non mesure tant qu'aucun tour n'a eu lieu : la
    // doublure ne rend son `result` porteur de `modelUsage` que sur un `send` (berlioz-child.mjs l.146 puis l.249-260 ;
    // la salve du `start` rend la main a l.144), et `model_usage` n'est pose que sur ce result (state.mjs l.403-407).
    // PREMIER RUN DU 15/09 (23:56) : ce temoin jouait APRES les tours de la page A, sur le meme moteur et le meme agent,
    // et lisait donc un modele MESURE ("claude-opus-4-1-20250805") - rouge d'instrument, pas d'interface. Il joue
    // maintenant en premier ; sa precondition positive est le check "decor" de la page A, joue juste apres sans aucun
    // tour entre les deux (cette page n'envoie rien). On attend le plan : la page a bien recu l'observe du moteur.
    await page
      .waitForFunction((f) => !!document.querySelector(`${f} [data-cellule="plan"]`), FICHE, { timeout: 10_000 })
      .catch(() => {});
    const b = await lireBarre(page);
    const modele = b?.cellules.modele;
    check(!!modele && !modele.creux && modele.texte === "0", `TEMOIN : sous barre-non-mesure-comme-zero, le modele non mesure se rend "${modele?.texte}" sans creux - la garantie rougit`);
    check(erreurs.length === 0, `page temoin barre : 0 erreur console (${erreurs.length})`);
  } finally {
    await s.close();
  }
}

// ==========================================================================
// PAGE A
// ==========================================================================
{
  const { s, page, erreurs, trames } = await nouvellePage();
  try {
    // --- 1. AVANT TOUT TOUR : ce qui se tait, et le non mesure en creux ---
    // DECOR MESURE (sidecar/test/berlioz-child.mjs l.79-142, lu le 15/09) : sur tout `start`, sans condition, la
    // doublure emet une salve d'outils (un Task, termine) puis deux TodoWrite. Avant tout tour : plan MESURE, zero
    // sous-agent en cours, pas de canal. On ATTEND la cellule plan : un etat asynchrone lu trop tot se lirait absent.
    const planVu = await page
      .waitForFunction((f) => !!document.querySelector(`${f} [data-cellule="plan"]`), FICHE, { timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    let b = await lireBarre(page);
    const clesAvant = Object.keys(b?.cellules ?? {}).join(",");
    check(planVu && clesAvant === "contexte,modele,plan", `CE QUI SE TAIT : avant tout tour, contexte, modele et le plan mesure ; ni sous-agents a zero, ni canal absent, ni tour (${clesAvant})`);
    const nonMesurees = Object.entries(b.cellules).filter(([, c]) => c.etat === "non-mesure");
    check(nonMesurees.map(([k]) => k).join(",") === "contexte,modele", `decor : contexte et modele non mesures avant tout tour, et affiches quand meme (${nonMesurees.map(([k]) => k).join(",")})`);
    check(
      nonMesurees.every(([, c]) => c.creux && !/\d/.test(c.texte)),
      `NON MESURE : chaque cellule non mesuree porte le creux du systeme, jamais un chiffre (${nonMesurees.map(([k, c]) => `${k}:${c.creux ? "creux" : c.texte}`).join(", ")})`,
    );
    check(b.cellules.plan?.etat === "mesure" && /^\d+\/\d+/.test(b.cellules.plan?.texte ?? ""), `PLAN MESURE : il s'affiche ("${b.cellules.plan?.texte}")`);

    // --- 2. APRES UN TOUR : contexte, modele reel ---
    await envoyer(page, "Un tour pour mesurer.");
    const mesure = await attendreMesure(page);
    b = await lireBarre(page);
    check(mesure && b.cellules.contexte.texte.startsWith("62 %"), `CONTEXTE mesure : "${b.cellules.contexte.texte}"`);
    check(b.cellules.modele.texte === "claude-opus-4-1-20250805", `MODELE REEL, identifiant entier dans le texte ("${b.cellules.modele.texte}")`);
    const clesApres = Object.keys(b.cellules).join(",");
    check(clesApres === "contexte,modele,plan", `apres un tour : toujours contexte, modele et plan, rien d'autre (${clesApres})`);

    // --- 3. LE DETAIL 1q + 1r ---
    await page.click(`${FICHE} [data-action="contexte-detail"]`);
    await page.waitForFunction((f) => !!document.querySelector(`${f} [data-surface="contexte-detail"]`), FICHE, { timeout: 5000 });
    const detail = await page.evaluate((f) => {
      const d = document.querySelector(`${f} [data-surface="contexte-detail"]`);
      const cases = [...d.querySelectorAll("[data-damier] [data-case]")].map((c) => c.getAttribute("data-case"));
      const compte = (k) => cases.filter((c) => c === k).length;
      const cpt = (k) => d.querySelector(`[data-compteur="${k}"] .rk-compteur-v`)?.textContent.trim() ?? null;
      return {
        titre: d.querySelector(".rk-detail-titre")?.textContent ?? "",
        cases: cases.length,
        encre: compte("encre"),
        libre: compte("libre"),
        legende: [...d.querySelectorAll("[data-legende]")].map((l) => l.getAttribute("data-legende")),
        pctLibre: d.querySelector('[data-legende="libre"] .rk-legende-pct')?.textContent.trim() ?? null,
        cacheLu: cpt("cache-lu"),
        cacheCree: cpt("cache-cree"),
        cout: cpt("cout"),
        expanded: document.querySelector(`${f} [data-action="contexte-detail"]`)?.getAttribute("aria-expanded"),
      };
    }, FICHE);
    check(detail.expanded === "true", "le detail s'ouvre, et la cellule le dit (aria-expanded)");
    check(detail.cases === 50 && /1 carré = 4/i.test(detail.titre), `1q : 50 cases, une case = 4K pour 200K ("${detail.titre}")`);
    check(detail.encre === 16 && detail.libre === 50 - 32, `1q : Messages 62K = 16 cases d'encre, 18 cases libres (${detail.encre}, ${detail.libre})`);
    check(detail.legende.join(",") === "Messages,System tools,Memory files,System prompt,libre" && detail.pctLibre === "38 %", `1q : legende et libre (${detail.legende.join(",")}, libre ${detail.pctLibre})`);
    check(!!detail.cacheLu && !!detail.cacheCree && detail.cacheLu !== detail.cacheCree, `1r : cache lu et cache cree SEPARES ("${detail.cacheLu}" / "${detail.cacheCree}")`);
    check(/4,82/.test(detail.cout ?? "") && /\$/.test(detail.cout ?? ""), `1r : cout cumule ("${detail.cout}")`);
    // Le detail en entier dans la fiche, son titre visible. La capture prend le
    // detail ET la barre : 420 px fixes depuis le bas de la fiche coupaient le
    // titre au premier passage (oracle du 11/09), sans rien dire de l'interface.
    const cadre = await cadreDetail(page);
    check(cadre.visible, `le detail tient dans la fiche, son titre visible (${cadre.dit})`);
    await page.screenshot({ path: path.join(OUT, "detail-1q-1r.png"), clip: cadre.clip });

    // --- 4. FERMER : Echap (sans fermer la fiche), puis le clic ailleurs ---
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    const apresEchap = await page.evaluate((f) => ({ detail: !!document.querySelector(`${f} [data-surface="contexte-detail"]`), fiche: !!document.querySelector(f) }), FICHE);
    check(!apresEchap.detail && apresEchap.fiche, `ECHAP ferme le detail SANS fermer la fiche (${JSON.stringify(apresEchap)})`);
    await page.click(`${FICHE} [data-action="contexte-detail"]`);
    await page.waitForFunction((f) => !!document.querySelector(`${f} [data-surface="contexte-detail"]`), FICHE, { timeout: 5000 });
    await page.click(`${FICHE} [data-fil="conversation"]`, { position: { x: 20, y: 20 } });
    await page.waitForTimeout(200);
    const apresClic = await page.evaluate((f) => !!document.querySelector(`${f} [data-surface="contexte-detail"]`), FICHE);
    check(!apresClic, "un clic ailleurs dans la fiche ferme le detail");

    // --- 5. LE TOUR EN DIRECT, HORS DE LA BARRE ---
    // La cellule Tour est retiree (ordre 2026-09-15-2053, sous-lot B). La duree du tour en direct reste dans le fil,
    // sur la ligne d'activite (ActiviteEnCours.tsx, formatDuree : "2,4 s"). Pendant un tour long, on echantillonne les
    // deux : aucune cellule tour, et une duree qui avance dans le fil.
    // La duree suit l'horloge MURALE (debut = `at` ISO, fin = Date.now()). Or celle de WSL saute (mesure du 11/09,
    // 16:48 : Date.now() de la page a recule de 2,1 s entre deux echantillons pris a 400 ms). Chaque echantillon porte
    // donc aussi l'horloge MONOTONE : si les deux divergent de plus de 300 ms, l'echantillonnage ne mesure rien et le
    // tour est rejoue une fois. Deux sauts : rouge, dit tel quel - jamais vert sur un tour qu'on n'a pas pu mesurer.
    const DUREE = '[data-surface="activite-en-cours"] .rk-reflechit .tabular-nums';
    const echantillonnerTour = async () => {
      const e0 = await page.evaluate(() => ({ mur: Date.now(), mono: performance.now() }));
      await envoyer(page, `${TOUR_LONG} Un tour qui dure.`);
      const direct = await page
        .waitForFunction(({ f, d }) => !!document.querySelector(`${f} ${d}`), { f: FICHE, d: DUREE }, { timeout: 10_000 })
        .then(() => true)
        .catch(() => false);
      const echantillons = [];
      const valeurs = [];
      let saut = 0;
      let celluleTour = 0;
      for (let i = 0; i < 7; i++) {
        const e = await page.evaluate(({ f, d }) => ({
          duree: document.querySelector(`${f} ${d}`)?.textContent.trim() ?? null,
          tour: !!document.querySelector(`${f} [data-cellule="tour"]`),
          mur: Date.now(),
          mono: performance.now(),
          vis: document.visibilityState,
        }), { f: FICHE, d: DUREE });
        const derive = e.mur - e0.mur - (e.mono - e0.mono);
        saut = Math.max(saut, Math.abs(derive));
        if (e.tour) celluleTour += 1;
        const note = `${Math.abs(derive) > 300 ? ` (horloge murale ${derive > 0 ? "+" : ""}${(derive / 1000).toFixed(1)} s)` : ""}${e.vis === "visible" ? "" : ` (${e.vis})`}`;
        echantillons.push(`+${((e.mono - e0.mono) / 1000).toFixed(1)} s ${e.duree ?? "aucune"}${e.tour ? " [CELLULE TOUR]" : ""}${note}`);
        if (e.duree) valeurs.push(e.duree);
        await page.waitForTimeout(400);
      }
      await page.waitForFunction((f) => !document.querySelector(`${f} [data-surface="activite-en-cours"] .rk-reflechit`), FICHE, { timeout: 10_000 });
      return { direct, echantillons, valeurs, saut, celluleTour };
    };
    let tour = await echantillonnerTour();
    const premier = tour.saut > 300 ? ` [1er essai rejoue, horloge murale : ${tour.echantillons.join(" | ")}]` : "";
    if (tour.saut > 300) tour = await echantillonnerTour();
    check(tour.direct && tour.celluleTour === 0, `PLUS DE CELLULE TOUR, meme pendant un tour (${tour.celluleTour} echantillon(s) sur 7 la montraient ; ligne d'activite vue : ${tour.direct})`);
    check(
      tour.saut <= 300 && tour.direct && tour.valeurs.length >= 2 && new Set(tour.valeurs).size >= 2,
      `DUREE DU TOUR, DANS LE FIL : elle avance (${tour.echantillons.join(" | ")})${tour.saut > 300 ? " - HORLOGE MURALE INSTABLE DEUX FOIS, rien de mesure" : ""}${premier}`,
    );

    // --- 5b. UNE DEMANDE D'ACCORD : la ligne d'attente du fil NOMME L'OUTIL ---
    // La cellule Outil a quitte la barre (elle disait "outil · en attente"), et la
    // carte ne nomme pas l'outil : une demande que le hub ne classe pas ("other",
    // cas de toute demande semee) n'y a ni nature ni commande.
    const { approval_id: accord } = await parLaPage(page, trames, "approval.seed", {
      agent: "vigie",
      tool: "Write",
      target: "notes/plan.md",
      title: "ecrire le plan",
      risk: "medium",
      context: "vecteur de la barre",
    });
    const attente = await page
      .waitForFunction((f) => document.querySelector(`${f} .rk-reflechit--attente`)?.textContent ?? null, FICHE, { timeout: 10_000 })
      .then((h) => h.jsonValue())
      .catch(() => null);
    check(/attend votre accord/i.test(attente ?? "") && /Write/.test(attente ?? ""), `ACCORD : la ligne d'attente du fil nomme l'outil ("${attente}")`);
    b = await lireBarre(page);
    check(/pause/.test(b.cellules.contexte.texte), `ACCORD : la cellule contexte dit la pause ("${b.cellules.contexte.texte}")`);
    check(
      new Set(Object.values(b.cellules).map((c) => c.top)).size === 1 && b.deborde <= 1,
      `ACCORD : la barre tient sur une ligne avec la pause (hauteur ${b.hauteur}, debord ${b.deborde})`,
    );
    await page.click(`${FICHE} button:has-text("Refuser")`);
    const levee = await page
      .waitForFunction((f) => !document.querySelector(`${f} .rk-reflechit--attente`), FICHE, { timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    check(levee, `ACCORD : refusee, la ligne d'attente disparait (${accord})`);

    // --- 6. UNE LIGNE A 480 PX, ET A 1024 X 700 ---
    const largeur = await page.$eval(FICHE, (e) => Math.round(e.getBoundingClientRect().width));
    b = await lireBarre(page);
    const tops = new Set(Object.values(b.cellules).map((c) => c.top));
    check(largeur === 480 && tops.size === 1 && b.deborde <= 1 && b.hauteur <= 44, `480 PX : une seule ligne, rien ne deborde (fiche ${largeur}, hauteur ${b.hauteur}, lignes ${tops.size}, debord ${b.deborde})`);
    await page.screenshot({ path: path.join(OUT, "barre-480.png"), clip: await page.$eval(`${FICHE} [data-barre-etat]`, (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top - 4, width: r.width, height: r.height + 8 }; }) });
    await page.setViewportSize({ width: 1024, height: 700 });
    await settle(page, { extraMs: 300 });
    b = await lireBarre(page);
    check(new Set(Object.values(b.cellules).map((c) => c.top)).size === 1 && b.deborde <= 1, `1024 x 700 : une seule ligne (${b.hauteur} px, debord ${b.deborde})`);
    // Le detail a 1024 x 700 : borne a 55 % de la fiche, il defile au besoin, et
    // son titre reste en haut.
    await page.click(`${FICHE} [data-action="contexte-detail"]`);
    await page.waitForFunction((f) => !!document.querySelector(`${f} [data-surface="contexte-detail"]`), FICHE, { timeout: 5000 });
    const petit = await cadreDetail(page);
    check(petit.visible, `1024 x 700 : le detail tient dans la fiche, son titre visible (${petit.dit})`);
    await page.keyboard.press("Escape");

    check(erreurs.length === 0, `page A : 0 erreur console (${erreurs.length})`);
    if (erreurs.length) console.error(erreurs);
  } finally {
    await s.close();
  }
}

// ==========================================================================
// TEMOINS (suite) : chaque levier doit faire rougir SA garantie ; barre-non-mesure-comme-zero joue avant la page A
// ==========================================================================
{
  const { s, page, erreurs } = await nouvellePage({ initStorage: { "roster:ui-sabotage": "barre-masque-le-rempli" } });
  try {
    // TEMOIN NEUF (sous-lot B). Precondition positive, meme decor et meme doublure : en page A, le plan mesure au
    // demarrage s'affiche avant ET apres un tour (checks "CE QUI SE TAIT" et "apres un tour"). Ici on attend le meme
    // point de mesure - un tour termine, le contexte mesure - pour que "absent" ne soit pas un "pas encore arrive".
    await envoyer(page, "Un tour pour le temoin.");
    const mesure = await attendreMesure(page);
    const b = await lireBarre(page);
    const cles = Object.keys(b?.cellules ?? {}).join(",");
    check(mesure && cles === "contexte,modele", `TEMOIN : sous barre-masque-le-rempli, le plan mesure disparait de la barre (${cles}, contexte mesure : ${mesure}) - le check "apres un tour" rougit`);
    check(erreurs.length === 0, `page temoin masque : 0 erreur console (${erreurs.length})`);
  } finally {
    await s.close();
  }
}
{
  const { s, page, erreurs } = await nouvellePage({ initStorage: { "roster:ui-sabotage": "cache-lu-cree-confondus" } });
  try {
    await envoyer(page, "Un tour pour le temoin.");
    await attendreMesure(page);
    await page.click(`${FICHE} [data-action="contexte-detail"]`);
    await page.waitForFunction((f) => !!document.querySelector(`${f} [data-surface="contexte-detail"]`), FICHE, { timeout: 5000 });
    const c = await page.evaluate((f) => {
      const v = (k) => document.querySelector(`${f} [data-compteur="${k}"] .rk-compteur-v`)?.textContent.trim() ?? null;
      return { lu: v("cache-lu"), cree: v("cache-cree") };
    }, FICHE);
    check(!!c.lu && c.lu === c.cree, `TEMOIN : sous cache-lu-cree-confondus, les deux compteurs rendent "${c.lu}" / "${c.cree}" - la garantie rougit`);
    check(erreurs.length === 0, `page temoin cache : 0 erreur console (${erreurs.length})`);
  } finally {
    await s.close();
  }
}

await srv.stop?.();
pont.arreter();
done();
