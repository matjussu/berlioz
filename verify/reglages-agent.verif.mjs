// VECTEUR DES REGLAGES D'UN AGENT DANS LA FICHE (refonte V7, lot 2d).
//
// Ce qu'il protege, dans l'ordre de l'ordre du 11/09 et de l'arbitrage de Jarvis
// (17h18, option A) :
//   - LES REGLAGES DANS LA FICHE : plus de modale. La porte `reglages-agent` vit
//     dans la fiche, et le bouton "Reglages de X" est une bascule (aria-pressed) ;
//   - LE FIL NON DEMONTE : couvert, il reste monte (meme noeud), et le brouillon
//     de la saisie survit a l'aller-retour ;
//   - LES QUATRE ONGLETS et ce que chacun porte ; les quatre sections de #162
//     groupees sous CAPACITES, dans leur ordre, les droits en tete ; un onglet
//     cache garde ses brouillons ;
//   - LA LARGEUR : 900 a 1440 (maquette SETW) et deux colonnes, une colonne sous
//     720 ; ce qui cede a 1024 x 700 ; rien ne deborde ; la poignee regle la
//     largeur des reglages sans toucher a celle du fil ;
//   - UNE FICHE REPLIEE garde ses reglages, sans declarer leur porte ;
//   - LE PIED VRAI : le compte des ecritures, et "Appliquees au prochain
//     demarrage" seulement avec une session vivante ET une ecriture ;
//   - LE POINT ORANGE de l'onglet qui porte un brouillon non enregistre ;
//   - ECHAP et la bascule, gestes gardes (D7) ;
//   - TROIS TEMOINS, un par levier, dans le meme run : chacun doit rougir.
//
// Et des MESURES, dites et non jugees : ce que coutent 480 et 900 px aux quatre
// sections (colonnes, hauteur a defiler, textes coupes, avec le nombre
// d'elements que l'instrument a regardes), et ce qui cede a 1024 x 700 -
// l'ordre du 11/09 demande "la largeur mesuree".
//
// LE POINT S'ALLUME UN RENDU APRES LE GESTE (clic, brouillon, effet, rendu du
// parent). Premiere version : le check lisait juste apres le clic, rougissait
// une fois sur deux (regression du 11/09, 17h52), et le temoin du levier, qui
// lisait au meme instant, aurait ete vert SANS levier. Le cas nominal et le
// temoin attendent donc la meme chose : que le brouillon soit etabli (le bouton
// Annuler des droits n'existe qu'alors), puis un temps de rendu.
//
// DECOR : doublure d'agent (sidecar/test/berlioz-child.mjs). ZERO QUOTA.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startPreview, launchPage, makeCheck, gotoWithRetry, settle } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { deplierCartesProvider, ongletReglagesAgent, ouvrirAgent } from "./portes.mjs";

const { check, done } = makeCheck();
const OUT = "verify/captures/reglages";
fs.mkdirSync(OUT, { recursive: true });
const WS = path.join(os.tmpdir(), "berlioz-reglages-agent");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

// Transport Telegram SIMULE (mock) : la page D cree un canal pour prouver le
// correctif « Aucun canal rattache » (ordre 2onglets). Sans le mock, channel.create
// tenterait un vrai getMe Telegram. Meme montage que test-channel-list.
const MOCK_STATE = path.join(WS, "tg-mock-state.json");
fs.writeFileSync(MOCK_STATE, JSON.stringify({ updates: [], calls: [] }, null, 2) + "\n");
const JETON_FACTICE = "1234567890:AAaaFACTICEfacticeFACTICEfactice0000000";

const pont = await demarrerPontDeTest({
  workspace: WS,
  env: {
    ROSTER_CHILD_PATH: path.resolve("sidecar/test/berlioz-child.mjs"),
    ROSTER_TG_TRANSPORT: path.resolve("sidecar/test/telegram-mock.mjs"),
    ROSTER_TG_MOCK_STATE: MOCK_STATE,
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

// Des noms qu'aucun autre bouton de l'accueil ne porte (`has-text` prend le premier).
for (const [slug, name] of [["vigie", "Vigie"], ["atlas", "Atlas"], ["cedre", "Cedre"], ["delta", "Delta"], ["somno", "Somno"]]) {
  await rpc("agent.create", { slug, name, allowed_tools: ["Read"], claude_md: `# ${name}\n` });
}
// Un canal Telegram (mock) pour Cedre, cree AVANT le boot des pages : la page D
// verifie que l'onglet Identite l'affiche (correctif « Aucun canal rattache »).
await rpc("channel.create", { name: "cedre", agent: "cedre", token: JETON_FACTICE });
await rpc("agent.start", { agent: "vigie" });
check(await attendreStatut("vigie", "idle"), "decor : Vigie tourne (au repos)");
check((await rpc("agent.status", { agent: "atlas" })).status === "stopped", "decor : Atlas est arrete");
// Somno : ENDORMI AVANT l'ouverture des pages (endormi = start puis suspend). La
// fenetre l'apprendra au boot par le rejeu des events retenus du pont - JAMAIS par
// un rpc apres coup, qui volerait le canal de push au front (pont mono-client). Il
// sert le test « Arreter marche sur un endormi » (page D).
await rpc("agent.start", { agent: "somno" });
check(await attendreStatut("somno", "idle"), "decor : Somno demarre");
await rpc("agent.suspend", { agent: "somno" });
check(await attendreStatut("somno", "stopped"), "decor : Somno est endormi");

const srv = await startPreview({ command: pont.viteCommand() });
const FICHE = (slug) => `[data-fiche="${slug}"]`;
const REGLAGES = '[data-surface="reglages-agent"]';

async function nouvellePage({ initStorage = null, largeur = 1440, hauteur = 900 } = {}) {
  const s = await launchPage({ device: "desktop", reducedMotion: "reduce", ...(initStorage ? { initStorage } : {}) });
  const erreurs = [];
  s.page.on("console", (m) => m.type() === "error" && erreurs.push(m.text()));
  s.page.on("pageerror", (e) => erreurs.push(String(e)));
  await s.page.setViewportSize({ width: largeur, height: hauteur });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  return { s, page: s.page, erreurs };
}
/** Une deuxieme fiche s'ouvre par le fond, qui reste cliquable (fond 1w) : l'onglet Accueil fermerait le dock. */
const ouvrirParLeFond = (page, nom) =>
  page.click(`[data-surface="accueil"] button:has-text('${nom}')`, { position: { x: 40, y: 12 } });
const ouvrirReglages = async (page, nom, slug) => {
  await page.click(`button[aria-label='Réglages de ${nom}']`);
  await page.waitForFunction((f) => !!document.querySelector(`${f} [data-surface="reglages-agent"]`), FICHE(slug), { timeout: 15_000 });
};
const attendreAbsents = (page, slug) =>
  page
    .waitForFunction((f) => !document.querySelector(`${f} [data-surface="reglages-agent"]`), FICHE(slug), { timeout: 5000 })
    .then(() => true)
    .catch(() => false);
const largeurFiche = (page, slug) => page.$eval(FICHE(slug), (e) => Math.round(e.getBoundingClientRect().width));
const cadre = (page, slug) =>
  page.$eval(FICHE(slug), (e) => {
    const r = e.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  });
const pied = (page, slug) =>
  page.evaluate((f) => {
    const p = document.querySelector(`${f} [data-pied-reglages]`);
    return { ecritures: Number(p?.getAttribute("data-ecritures") ?? -1), note: !!p?.querySelector("[data-note-demarrage]") };
  }, FICHE(slug));
const points = (page, slug) =>
  page.$$eval(`${FICHE(slug)} ${REGLAGES} [role="tab"][data-brouillon]`, (ts) => ts.map((t) => t.getAttribute("data-onglet")));
/** Un brouillon PERSISTANT est ETABLI. Depuis l'ordre 2onglets, le panneau
 *  « Sans approbation » (droits) est retire ; on etablit le brouillon par les
 *  PAIRS (RolePairsAgent, onglet Identite), dont le bouton Annuler n'existe que
 *  si le brouillon differe de l'enregistre. Puis le parent a eu le temps de
 *  rendre le point. Meme attente pour le cas nominal et pour le temoin. */
const attendreBrouillonPairs = async (page, slug) => {
  await page.waitForSelector(`${FICHE(slug)} [data-surface="role-pairs-agent"] button:has-text("Annuler")`, { timeout: 5000 });
  await page.waitForTimeout(400);
};
const attendreEcritures = (page, slug, n) =>
  page
    .waitForFunction(([f, v]) => document.querySelector(`${f} [data-pied-reglages]`)?.getAttribute("data-ecritures") === String(v), [FICHE(slug), n], { timeout: 10_000 })
    .then(() => true)
    .catch(() => false);

/** Ce que l'onglet actif coute a la largeur courante : colonnes, hauteur, debord, textes coupes. */
const mesurerOnglet = (page, slug, onglet) =>
  page.evaluate(
    ([f, o]) => {
      const racine = document.querySelector(`${f} .rk-reglages`);
      const panneau = racine?.querySelector(`[role="tabpanel"][data-onglet="${o}"]`);
      const corps = racine?.querySelector(".rk-reglages-corps");
      if (!racine || !panneau || !corps) return null;
      // TEMOIN DE L'INSTRUMENT : combien d'elements susceptibles d'etre coupes
      // il a regardes. "0 texte coupe" sur 0 candidat ne dirait rien.
      const candidats = [...panneau.querySelectorAll("*")].filter(
        (e) => e.children.length === 0 && getComputedStyle(e).textOverflow === "ellipsis" && e.checkVisibility({ visibilityProperty: true }),
      );
      const tronques = candidats
        .filter((e) => e.scrollWidth > e.clientWidth + 1)
        .map((e) => (e.textContent ?? "").trim().slice(0, 32));
      return {
        candidats: candidats.length,
        largeur: Math.round(racine.getBoundingClientRect().width),
        colonnes: getComputedStyle(panneau).gridTemplateColumns.trim().split(/\s+/).length,
        hauteur: Math.round(panneau.scrollHeight),
        visible: Math.round(corps.clientHeight),
        debord: Math.max(corps.scrollWidth - corps.clientWidth, racine.scrollWidth - racine.clientWidth),
        tronques,
      };
    },
    [FICHE(slug), onglet],
  );
const dire = (m) =>
  `${m.largeur} px, ${m.colonnes} colonne(s), ${m.hauteur} px de contenu pour ${m.visible} visibles, debord ${m.debord}, ${m.tronques.length} texte(s) coupe(s) sur ${m.candidats} candidat(s)${m.tronques.length ? ` : ${m.tronques.join(" | ")}` : ""}`;

// Ce que chaque onglet porte : ses sections a l'ecran, ses mots (en minuscules,
// `innerText` rend les capitales du CSS). Refonte 4 -> 2 onglets (ordre 2onglets) :
// IDENTITE absorbe le reseau (role + pairs), MOTEUR absorbe les capacites (MCP,
// connecteurs, plugins/skills). Le panneau « Sans approbation » (droits) et le
// bloc « Vu en derniere session » sont retires.
const PORTE = {
  identite: {
    sels: ["[data-claude-md]", '[data-surface="role-pairs-agent"]'],
    mots: ["personnalité", "canal", "signe", "rôle", "pairs"],
  },
  moteur: {
    sels: ['[data-surface="mcp-agent"]', '[data-surface="connecteurs-agent"]', '[data-surface="plugins-skills-agent"]'],
    mots: ["modèle", "niveau de réflexion", "serveurs mcp", "connecteurs", "plugins", "skills", "arrêt"],
  },
};
const TOUS = Object.values(PORTE).flatMap((p) => p.sels);

// ==========================================================================
// PAGE A - 1440 x 900, Vigie vivante
// ==========================================================================
{
  const { s, page, erreurs } = await nouvellePage();
  try {
    await ouvrirAgent(page, "Vigie");
    await page.waitForFunction((f) => !!document.querySelector(`${f} textarea`), FICHE("vigie"), { timeout: 15_000 });
    const BROUILLON = "Un brouillon qui doit survivre aux reglages.";
    await page.fill(`${FICHE("vigie")} textarea`, BROUILLON);
    await page.$eval(`${FICHE("vigie")} textarea`, (t) => {
      t.dataset.marque = "avant-reglages";
    });
    const avant = await largeurFiche(page, "vigie");
    check(avant === 480, `decor : la fiche lit a 480 px avant les reglages (${avant})`);

    // --- 1. DANS LA FICHE, LE FIL MONTE DESSOUS ---
    await ouvrirReglages(page, "Vigie", "vigie");
    await settle(page, { extraMs: 300 });
    const dans = await page.evaluate((f) => {
      const r = document.querySelector('[data-surface="reglages-agent"]');
      const fiche = document.querySelector(f);
      const sous = fiche.querySelector("[data-sous-reglages]");
      const saisie = fiche.querySelector("[data-sous-reglages] textarea");
      return {
        dansLaFiche: !!r && fiche.contains(r),
        portes: document.querySelectorAll('[data-surface="reglages-agent"]').length,
        position: r ? getComputedStyle(r).position : null,
        presse: fiche.querySelector('[data-action="reglages"]')?.getAttribute("aria-pressed"),
        filCache: !!sous && getComputedStyle(sous).visibility === "hidden" && sous.hasAttribute("inert"),
        saisieMontee: saisie?.dataset.marque === "avant-reglages" && saisie.value.length > 0,
      };
    }, FICHE("vigie"));
    check(dans.dansLaFiche && dans.portes === 1 && dans.position !== "fixed", `DANS LA FICHE : une seule porte reglages-agent, dans la fiche, pas en calque fixe (${JSON.stringify(dans)})`);
    check(dans.presse === "true", `le bouton Reglages le dit ouvert : aria-pressed=${dans.presse}`);
    check(dans.filCache && dans.saisieMontee, `LE FIL RESTE MONTE sous les reglages, cache et inerte ; la saisie est le meme noeud, brouillon compris (cache ${dans.filCache}, monte ${dans.saisieMontee})`);
    const L900 = await largeurFiche(page, "vigie");
    check(L900 === 900, `LARGEUR : a 1440, la fiche prend la largeur des reglages, 900 (${L900})`);

    // --- 2. LES DEUX ONGLETS (ordre 2onglets) ---
    const onglets = await page.$$eval(`${REGLAGES} [role="tab"]`, (ts) => ts.map((t) => ({ id: t.getAttribute("data-onglet"), choisi: t.getAttribute("aria-selected") })));
    check(
      onglets.map((o) => o.id).join(",") === "identite,moteur" && onglets[0].choisi === "true",
      `ONGLETS : deux, IDENTITE a l'ouverture (${onglets.map((o) => `${o.id}:${o.choisi}`).join(" ")})`,
    );
    for (const [onglet, p] of Object.entries(PORTE)) {
      await ongletReglagesAgent(page, onglet);
      const v = await page.evaluate(
        ([f, sels, o]) => ({
          vus: Object.fromEntries(sels.map((q) => [q, !!document.querySelector(`${f} ${q}`)?.checkVisibility({ visibilityProperty: true })])),
          texte: (document.querySelector(`${f} [role="tabpanel"][data-onglet="${o}"]`)?.innerText ?? "").toLowerCase(),
        }),
        [FICHE("vigie"), TOUS, onglet],
      );
      const absentes = p.sels.filter((q) => !v.vus[q]);
      const intruses = TOUS.filter((q) => !p.sels.includes(q) && v.vus[q]);
      const mots = p.mots.filter((m) => !v.texte.includes(m));
      check(
        absentes.length === 0 && intruses.length === 0 && mots.length === 0,
        `ONGLET ${onglet} : ses sections a l'ecran (absentes : ${absentes.join(" ") || "aucune"}), aucune d'un autre onglet (${intruses.join(" ") || "aucune"}), mots manquants : ${mots.join(", ") || "aucun"}`,
      );
      const m = await mesurerOnglet(page, "vigie", onglet);
      check(m?.debord <= 1, `900 : l'onglet ${onglet} ne deborde pas (${m?.debord})`);
      await page.screenshot({ path: path.join(OUT, `onglet-${onglet}-900.png`), clip: await cadre(page, "vigie") });
    }

    // --- 3. LES SECTIONS DE CAPACITES, SOUS MOTEUR, DANS LEUR ORDRE (ordre 2onglets) ---
    // Le panneau « Sans approbation » (droits-agent) est RETIRE ; l'ordre restant
    // descend par ce que le reglage engage : MCP execute, connecteurs voient,
    // plugins chargent, skills.
    await ongletReglagesAgent(page, "moteur");
    const ordre = await page.evaluate((f) => {
      const p = document.querySelector(`${f} [role="tabpanel"][data-onglet="moteur"]`);
      const surfaces = [...p.querySelectorAll("[data-surface]")].map((e) => e.getAttribute("data-surface"));
      const titres = [...p.querySelectorAll('[data-surface="plugins-skills-agent"] .rk-libelle')].map((e) => e.textContent.trim());
      return { surfaces, titres };
    }, FICHE("vigie"));
    const rang = (nom) => ordre.surfaces.indexOf(nom);
    check(
      rang("droits-agent") === -1 &&
        rang("mcp-agent") >= 0 &&
        rang("mcp-agent") < rang("connecteurs-agent") &&
        rang("connecteurs-agent") < rang("plugins-skills-agent") &&
        ordre.titres.indexOf("Plugins") >= 0 &&
        ordre.titres.indexOf("Plugins") < ordre.titres.indexOf("Skills"),
      `capacites sous MOTEUR : pas de droits, puis MCP, connecteurs, plugins, skills (${ordre.surfaces.join(" > ")} ; ${ordre.titres.join(" > ")})`,
    );

    // --- 4. MESURE : 900, 480 ET 380, LES CARTES DEPLIEES ---
    await deplierCartesProvider(page, "connecteurs-agent");
    await deplierCartesProvider(page, "plugins-skills-agent");
    await settle(page, { extraMs: 200 });
    const m900 = await mesurerOnglet(page, "vigie", "moteur");
    console.log(`MESURE moteur a 900 : ${dire(m900)}`);
    check(m900.colonnes === 2 && m900.debord <= 1, `900 : deux colonnes, rien ne deborde (${m900.colonnes} colonnes, debord ${m900.debord})`);
    await page.screenshot({ path: path.join(OUT, "moteur-900-deplie.png"), clip: await cadre(page, "vigie") });
    // La poignee, pendant les reglages, regle LEUR largeur : 900 - 420 = 480.
    const glisser = async (dx) => {
      const g = await page.$eval("[data-poignee]", (e) => {
        const r = e.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      await page.mouse.move(g.x, g.y);
      await page.mouse.down();
      await page.mouse.move(g.x + dx, g.y, { steps: 6 });
      await page.mouse.up();
      await settle(page, { extraMs: 200 });
    };
    // LA BARRE D'ONGLETS TIENT-ELLE ? L'oracle du 11/09 l'a vue coupee a 480
    // (RESEAU sous le bouton de fermeture, liste defilant en largeur), la ou le
    // vecteur ne mesurait le debord des onglets qu'a 572.
    const debordOnglets = () =>
      page.$eval(`${FICHE("vigie")} .rk-reglages-onglets`, (e) => e.scrollWidth - e.clientWidth);
    await glisser(420);
    const L480 = await largeurFiche(page, "vigie");
    const m480 = await mesurerOnglet(page, "vigie", "moteur");
    const o480 = await debordOnglets();
    console.log(`MESURE moteur a 480 : ${dire(m480)}, onglets debord ${o480}`);
    check(
      L480 === 480 && m480.colonnes === 1 && m480.debord <= 1 && o480 <= 1,
      `480 : la poignee regle les reglages (fiche ${L480}), une colonne, rien ne deborde, les deux onglets tiennent (${m480.colonnes}, ${m480.debord}, onglets ${o480})`,
    );
    await page.screenshot({ path: path.join(OUT, "moteur-480-deplie.png"), clip: await cadre(page, "vigie") });
    // La borne basse de la poignee (Debut au clavier) : ce que 380 px coutent.
    await page.focus("[data-poignee]");
    await page.keyboard.press("Home");
    await settle(page, { extraMs: 200 });
    const m380 = await mesurerOnglet(page, "vigie", "moteur");
    const o380 = await debordOnglets();
    console.log(`MESURE moteur a 380 : ${dire(m380)}, onglets debord ${o380}`);
    check(
      m380.largeur === 380 && m380.debord <= 1 && o380 <= 1,
      `380 (borne de la poignee) : rien ne deborde, les deux onglets tiennent (${m380.largeur}, ${m380.debord}, onglets ${o380})`,
    );
    await page.screenshot({ path: path.join(OUT, "moteur-380.png"), clip: await cadre(page, "vigie") });
    await page.keyboard.press("End");
    await settle(page, { extraMs: 200 });
    await glisser(0);
    const Lfin = await largeurFiche(page, "vigie");
    if (Lfin !== 900) await glisser(Lfin - 900);
    check((await largeurFiche(page, "vigie")) === 900, `la poignee les ramene a 900 (${await largeurFiche(page, "vigie")})`);

    // --- 5. LE PIED ET LE POINT ---
    const p0 = await pied(page, "vigie");
    check(p0.ecritures === 0 && !p0.note, `PIED : avant toute ecriture, aucun compte et pas de note (${JSON.stringify(p0)})`);
    check((await points(page, "vigie")).length === 0, "POINT : aucun onglet ne porte de brouillon a l'ouverture");
    // Le brouillon PERSISTANT vient des PAIRS (onglet Identite ; le panneau
    // « Sans approbation » est retire). Cocher un pair allume le point d'IDENTITE.
    await ongletReglagesAgent(page, "identite");
    await page.click(`${FICHE("vigie")} [data-surface="role-pairs-agent"] [data-pair="atlas"]`);
    await attendreBrouillonPairs(page, "vigie");
    const pPairs = await points(page, "vigie");
    check(JSON.stringify(pPairs) === '["identite"]', `POINT : le brouillon des pairs allume IDENTITE, et lui seul (${JSON.stringify(pPairs)})`);
    await ongletReglagesAgent(page, "moteur");
    await ongletReglagesAgent(page, "identite");
    const coche = await page.$eval(`${FICHE("vigie")} [data-surface="role-pairs-agent"] [data-pair="atlas"]`, (b) => b.getAttribute("data-actif"));
    check(coche === "oui" && JSON.stringify(await points(page, "vigie")) === '["identite"]', `ONGLET CACHE, PAS DEMONTE : le brouillon des pairs survit a un changement d'onglet (atlas ${coche})`);
    await page.click(`${FICHE("vigie")} [data-surface="role-pairs-agent"] button:has-text("Enregistrer les pairs")`);
    const une = await attendreEcritures(page, "vigie", 1);
    const p1 = await pied(page, "vigie");
    check(une && p1.ecritures === 1 && p1.note, `PIED : une ecriture sur un agent VIVANT, le compte dit 1 et la note apparait (${JSON.stringify(p1)})`);
    // Le point des pairs s'eteint APRES le rechargement (chargerPairs, un RPC de
    // plus que le compte d'ecritures) : on attend qu'il tombe, sans le lire trop tot.
    const eteintPairs = await page
      .waitForFunction(
        (f) => document.querySelectorAll(`${f} [data-surface="reglages-agent"] [role="tab"][data-brouillon]`).length === 0,
        FICHE("vigie"),
        { timeout: 5000 },
      )
      .then(() => true)
      .catch(() => false);
    check(eteintPairs, "POINT : enregistre, le brouillon des pairs s'eteint");
    await page.screenshot({ path: path.join(OUT, "pied-une-ecriture.png"), clip: await cadre(page, "vigie") });
    await ongletReglagesAgent(page, "identite");
    await page.fill(`${FICHE("vigie")} [data-claude-md]`, "# Vigie\nUne regle de plus.\n");
    // Le point du CLAUDE.md vit entre la frappe et l'autosave (700 ms) : on
    // l'attend dans cette fenetre, pas apres.
    const pMd = await page
      .waitForFunction(
        (f) => {
          const t = [...document.querySelectorAll(`${f} [data-surface="reglages-agent"] [role="tab"][data-brouillon]`)].map((e) => e.getAttribute("data-onglet"));
          return t.length ? t : null;
        },
        FICHE("vigie"),
        { timeout: 600 },
      )
      .then((h) => h.jsonValue())
      .catch(() => []);
    check(JSON.stringify(pMd) === '["identite"]', `POINT : un CLAUDE.md pas encore enregistre allume IDENTITE (${JSON.stringify(pMd)})`);
    const deux = await attendreEcritures(page, "vigie", 2);
    check(deux && (await points(page, "vigie")).length === 0, "POINT : l'autosave du CLAUDE.md a abouti, le point s'eteint et le compte dit 2");

    // --- 6. UNE FICHE REPLIEE GARDE SES REGLAGES, SANS DECLARER LEUR PORTE ---
    // Un brouillon frais (pairs, sur Identite) et un onglet NON par defaut (Moteur)
    // a preserver a travers le repli.
    await ongletReglagesAgent(page, "identite");
    await page.click(`${FICHE("vigie")} [data-surface="role-pairs-agent"] [data-pair="cedre"]`);
    await attendreBrouillonPairs(page, "vigie");
    await ongletReglagesAgent(page, "moteur");
    await ouvrirParLeFond(page, "Atlas");
    await page.waitForFunction(() => document.querySelector('[data-fiche="atlas"]')?.getAttribute("data-lue") === "oui", null, { timeout: 10_000 });
    await settle(page, { extraMs: 200 });
    const replie = await page.evaluate(() => ({
      portes: document.querySelectorAll('[data-surface="reglages-agent"]').length,
      montes: !!document.querySelector('[data-fiche="vigie"] .rk-reglages'),
      atlas: Math.round(document.querySelector('[data-fiche="atlas"]').getBoundingClientRect().width),
    }));
    check(replie.portes === 0 && replie.montes && replie.atlas === 480, `REPLIEE : les reglages de Vigie restent montes sous sa bande, leur porte se tait, Atlas lit a 480 (${JSON.stringify(replie)})`);
    await page.click('[data-fiche="vigie"] [data-bande]');
    await page.waitForFunction(() => document.querySelector('[data-fiche="vigie"]')?.getAttribute("data-lue") === "oui", null, { timeout: 10_000 });
    await settle(page, { extraMs: 200 });
    const redeplie = await page.evaluate((f) => ({
      porte: !!document.querySelector(`${f} [data-surface="reglages-agent"]`),
      brouillon: [...document.querySelectorAll(`${f} [data-surface="reglages-agent"] [role="tab"][data-brouillon]`)].map((e) => e.getAttribute("data-onglet")),
      onglet: document.querySelector(`${f} [data-surface="reglages-agent"]`)?.getAttribute("data-onglet-actif"),
      largeur: Math.round(document.querySelector(f).getBoundingClientRect().width),
    }), FICHE("vigie"));
    check(
      redeplie.porte && JSON.stringify(redeplie.brouillon) === '["identite"]' && redeplie.onglet === "moteur" && redeplie.largeur === 900,
      `DEPLIEE : les reglages reviennent tels quels, onglet, brouillon et largeur compris (${JSON.stringify(redeplie)})`,
    );

    // --- 7. FERMER : le fil revient, le meme noeud, le brouillon, SA largeur ---
    await page.click(`${FICHE("vigie")} ${REGLAGES} button[aria-label="Fermer les réglages"]`);
    const fermes = await attendreAbsents(page, "vigie");
    await settle(page, { extraMs: 200 });
    const apres = await page.evaluate((f) => {
      const t = document.querySelector(`${f} textarea`);
      return {
        marque: t?.dataset.marque ?? null,
        valeur: t?.value ?? null,
        visible: !!t?.checkVisibility({ visibilityProperty: true }),
        presse: document.querySelector(`${f} [data-action="reglages"]`)?.getAttribute("aria-pressed"),
        largeur: Math.round(document.querySelector(f).getBoundingClientRect().width),
      };
    }, FICHE("vigie"));
    check(fermes && apres.marque === "avant-reglages" && apres.valeur === BROUILLON && apres.visible, `FERMES : le fil revient, la saisie est le MEME noeud, brouillon intact (${JSON.stringify({ ...apres, largeur: undefined })})`);
    check(apres.presse === "false", `le bouton Reglages le dit ferme : aria-pressed=${apres.presse}`);
    check(apres.largeur === 480, `FERMES : la fiche revient a SA largeur de lecture, 480 - la poignee des reglages n'y a pas touche (${apres.largeur})`);

    // --- 8. BASCULE ET ECHAP, gestes gardes ---
    await ouvrirReglages(page, "Vigie", "vigie");
    await page.click("button[aria-label='Réglages de Vigie']");
    check(await attendreAbsents(page, "vigie"), "BASCULE : le meme bouton ouvre puis referme les reglages");
    await ouvrirReglages(page, "Vigie", "vigie");
    await page.keyboard.press("Escape");
    const echap = await page
      .waitForFunction(() => !document.querySelector('[data-fiche="vigie"]'), null, { timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    check(echap, "ECHAP ferme la fiche lue, reglages compris, comme avant le lot (D7)");

    check(erreurs.length === 0, `page A : 0 erreur console (${erreurs.length})`);
    if (erreurs.length) console.error(erreurs);
  } finally {
    await s.close();
  }
}

// ==========================================================================
// PAGE B - un agent ARRETE : l'ecriture est comptee, la note ne s'affiche pas
// ==========================================================================
{
  const { s, page, erreurs } = await nouvellePage();
  try {
    await ouvrirAgent(page, "Atlas");
    await ouvrirReglages(page, "Atlas", "atlas");
    // Une ecriture sur un agent ARRETE : l'autosave du CLAUDE.md (onglet Identite,
    // par defaut). Le panneau « Sans approbation » est retire, on ne passe plus
    // par lui.
    await page.waitForSelector(`${FICHE("atlas")} [data-claude-md]`, { timeout: 15_000 });
    await page.fill(`${FICHE("atlas")} [data-claude-md]`, "# Atlas\nune regle de plus.\n");
    const ok = await attendreEcritures(page, "atlas", 1);
    const p = await pied(page, "atlas");
    check(ok && p.ecritures === 1 && !p.note, `PIED : sur un agent ARRETE, l'ecriture est comptee et la note se tait - aucune session ne l'attend (${JSON.stringify(p)})`);
    check(erreurs.length === 0, `page B : 0 erreur console (${erreurs.length})`);
    if (erreurs.length) console.error(erreurs);
  } finally {
    await s.close();
  }
}

// ==========================================================================
// PAGE C - 1024 x 700 : une fiche, puis quatre
// ==========================================================================
{
  const { s, page, erreurs } = await nouvellePage({ largeur: 1024, hauteur: 700 });
  try {
    await ouvrirAgent(page, "Vigie");
    await ouvrirReglages(page, "Vigie", "vigie");
    await settle(page, { extraMs: 300 });
    const seule = await largeurFiche(page, "vigie");
    const debords = {};
    for (const o of Object.keys(PORTE)) {
      await ongletReglagesAgent(page, o);
      debords[o] = (await mesurerOnglet(page, "vigie", o))?.debord;
    }
    await ongletReglagesAgent(page, "moteur");
    const mCap = await mesurerOnglet(page, "vigie", "moteur");
    const piedVu = await page.evaluate((f) => {
      const fi = document.querySelector(f).getBoundingClientRect();
      const p = document.querySelector(`${f} [data-pied-reglages]`).getBoundingClientRect();
      return p.top >= fi.top && p.bottom <= fi.bottom + 1;
    }, FICHE("vigie"));
    console.log(`MESURE 1024 x 700, une fiche : moteur ${dire(mCap)}`);
    check(
      seule === 900 && mCap.colonnes === 2 && Object.values(debords).every((d) => d <= 1) && piedVu,
      `1024 x 700, une fiche : les reglages gardent 900 et deux colonnes, rien ne deborde (${JSON.stringify(debords)}), le pied reste dans la fiche`,
    );
    await page.screenshot({ path: path.join(OUT, "moteur-1024x700.png"), clip: await cadre(page, "vigie") });
    await page.click("button[aria-label='Réglages de Vigie']");
    await attendreAbsents(page, "vigie");
    for (const nom of ["Atlas", "Cedre", "Delta"]) await ouvrirParLeFond(page, nom);
    await page.waitForFunction(() => document.querySelector('[data-fiche="delta"]')?.getAttribute("data-lue") === "oui", null, { timeout: 10_000 });
    await ouvrirReglages(page, "Delta", "delta");
    await settle(page, { extraMs: 300 });
    const w = await largeurFiche(page, "delta");
    const bandes = await page.$$eval("[data-bande]", (bs) => bs.map((b) => b.getAttribute("data-bande")));
    await ongletReglagesAgent(page, "moteur");
    const m4 = await mesurerOnglet(page, "delta", "moteur");
    const tete = await page.$eval(`${FICHE("delta")} .rk-reglages-onglets`, (e) => e.scrollWidth - e.clientWidth);
    console.log(`MESURE 1024 x 700, quatre fiches : reglages ${w} px, bandes ${bandes.join(",")}, moteur ${dire(m4)}, onglets debord ${tete}`);
    check(
      w < 900 && w >= 380 && bandes.length === 3 && bandes.every((b) => b === "compacte") && m4.colonnes === 1 && m4.debord <= 1 && tete <= 1,
      `1024 x 700, quatre fiches : les bandes cedent d'abord (compactes), puis les reglages (${w} px, une colonne), rien ne deborde, les deux onglets tiennent (${tete})`,
    );
    await page.screenshot({ path: path.join(OUT, "quatre-fiches-1024x700.png") });
    check(erreurs.length === 0, `page C : 0 erreur console (${erreurs.length})`);
    if (erreurs.length) console.error(erreurs);
  } finally {
    await s.close();
  }
}

// ==========================================================================
// PAGE D - LE CANAL S'AFFICHE, ET ARRETER MARCHE SUR UN ENDORMI (ordre 2onglets)
// ==========================================================================
{
  const { s, page, erreurs } = await nouvellePage();
  try {
    // (a) LE CANAL S'AFFICHE (correctif « Aucun canal rattache »). Un canal a ete
    // cree pour Cedre dans le decor, AVANT le boot ; l'onglet Identite le montre.
    await ouvrirAgent(page, "Cedre");
    await ouvrirReglages(page, "Cedre", "cedre");
    await ongletReglagesAgent(page, "identite");
    const canal = await page.evaluate((f) => {
      const bloc = [...document.querySelectorAll(`${f} .rk-libelle`)]
        .find((e) => e.textContent.trim() === "Canal")
        ?.closest(".rk-reglages-cellule");
      const txt = (bloc?.innerText ?? "").toLowerCase().replace(/\s+/g, " ").trim();
      return { txt: txt.slice(0, 90), rattache: !txt.includes("aucun canal") };
    }, FICHE("cedre"));
    check(
      canal.rattache && canal.txt.includes("telegram") && canal.txt.includes("@cedre"),
      `CANAL : l'onglet Identite affiche le canal rattache (Telegram @cedre), pas « Aucun canal rattache » ("${canal.txt}")`,
    );
    await page.screenshot({ path: path.join(OUT, "canal-rattache.png"), clip: await cadre(page, "cedre") });

    // (b) ARRETER MARCHE SUR UN ENDORMI, SANS REVEIL PREALABLE. Somno est ENDORMI
    // (decor, appris au boot). Sur l'onglet Moteur, le bouton Arreter est ACTIF ;
    // le clic - PAR LA PAGE, jamais par rpc (pont mono-client) - l'arrete sans le
    // reveiller. Il n'est alors plus endormi : le bouton se desactive (deja coupe).
    await ouvrirParLeFond(page, "Somno");
    await page.waitForFunction(() => document.querySelector('[data-fiche="somno"]')?.getAttribute("data-lue") === "oui", null, { timeout: 10_000 });
    await ouvrirReglages(page, "Somno", "somno");
    await ongletReglagesAgent(page, "moteur");
    const actif = await page
      .waitForFunction(
        (f) => {
          const b = document.querySelector(`${f} button[data-action="arreter"]`);
          return b && !b.disabled ? true : null;
        },
        FICHE("somno"),
        { timeout: 8000 },
      )
      .then(() => true)
      .catch(() => false);
    check(actif, "ARRETER/endormi : sur un agent endormi, le bouton Arreter est ACTIF (pas de reveil prealable)");
    await page.screenshot({ path: path.join(OUT, "arreter-endormi-actif.png"), clip: await cadre(page, "somno") });
    await page.click(`${FICHE("somno")} button[data-action="arreter"]`);
    const desactive = await page
      .waitForFunction(
        (f) => {
          const b = document.querySelector(`${f} button[data-action="arreter"]`);
          return b && b.disabled ? true : null;
        },
        FICHE("somno"),
        { timeout: 8000 },
      )
      .then(() => true)
      .catch(() => false);
    check(desactive, "ARRETER/endormi : apres le clic, l'agent est arrete SANS reveil - le bouton se desactive (deja coupe)");

    check(erreurs.length === 0, `page D : 0 erreur console (${erreurs.length})`);
    if (erreurs.length) console.error(erreurs);
  } finally {
    await s.close();
  }
}

// ==========================================================================
// TEMOINS : chaque levier doit faire rougir SA garantie
// ==========================================================================
{
  const { s, page, erreurs } = await nouvellePage({ initStorage: { "roster:ui-sabotage": "reglages-demonte-le-fil" } });
  try {
    await ouvrirAgent(page, "Vigie");
    await page.waitForFunction((f) => !!document.querySelector(`${f} textarea`), FICHE("vigie"), { timeout: 15_000 });
    await page.fill(`${FICHE("vigie")} textarea`, "Brouillon du temoin.");
    await ouvrirReglages(page, "Vigie", "vigie");
    await page.click(`${FICHE("vigie")} ${REGLAGES} button[aria-label="Fermer les réglages"]`);
    await attendreAbsents(page, "vigie");
    const v = await page.$eval(`${FICHE("vigie")} textarea`, (t) => t.value);
    check(v === "", `TEMOIN : sous reglages-demonte-le-fil, le brouillon de la saisie est perdu ("${v}") - la garantie rougit`);
    check(erreurs.length === 0, `page temoin fil : 0 erreur console (${erreurs.length})`);
  } finally {
    await s.close();
  }
}
{
  const { s, page, erreurs } = await nouvellePage({ initStorage: { "roster:ui-sabotage": "reglages-note-toujours" } });
  try {
    await ouvrirAgent(page, "Atlas");
    await ouvrirReglages(page, "Atlas", "atlas");
    const p = await pied(page, "atlas");
    check(p.ecritures === 0 && p.note, `TEMOIN : sous reglages-note-toujours, un agent ARRETE sans aucune ecriture porte la note (${JSON.stringify(p)}) - la garantie rougit`);
    check(erreurs.length === 0, `page temoin note : 0 erreur console (${erreurs.length})`);
  } finally {
    await s.close();
  }
}
{
  const { s, page, erreurs } = await nouvellePage({ initStorage: { "roster:ui-sabotage": "reglages-point-muet" } });
  try {
    await ouvrirAgent(page, "Vigie");
    await ouvrirReglages(page, "Vigie", "vigie");
    await ongletReglagesAgent(page, "identite");
    // Delta : un pair JAMAIS enregistre pour Vigie (le workspace est partage entre
    // les pages ; atlas l'a ete en page A). Le cocher l'active (data-actif "oui")
    // et etablit un brouillon franc.
    await page.waitForSelector(`${FICHE("vigie")} [data-surface="role-pairs-agent"] [data-pair="delta"]`, { timeout: 15_000 });
    await page.click(`${FICHE("vigie")} [data-surface="role-pairs-agent"] [data-pair="delta"]`);
    // La MEME attente que le cas nominal : un temoin qui lirait plus tot serait
    // vert d'avoir lu trop tot, pas d'avoir vu le levier.
    await attendreBrouillonPairs(page, "vigie");
    const modifie = await page.$eval(`${FICHE("vigie")} [data-surface="role-pairs-agent"] [data-pair="delta"]`, (b) => b.getAttribute("data-actif"));
    const p = await points(page, "vigie");
    check(modifie === "oui" && p.length === 0, `TEMOIN : sous reglages-point-muet, un brouillon de pairs ETABLI (delta ${modifie}, Annuler present) n'allume aucun onglet (${JSON.stringify(p)}) - la garantie rougit`);
    check(erreurs.length === 0, `page temoin point : 0 erreur console (${erreurs.length})`);
  } finally {
    await s.close();
  }
}

await srv.stop?.();
pont.arreter();
done();
