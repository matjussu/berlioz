// VECTEUR DU CIEL DE L'ACCUEIL - refonte V7, lot 1a.
//
// CE QU'IL JUGE, et pourquoi chacun a son temoin.
//  1. LE CIEL SUIT L'HEURE DU POSTE : quatre heures epinglees, quatre etats, et
//     leurs bandes reellement peintes. Temoin : sous le levier
//     `ciel-toujours-jour`, 23 h rend un ciel de jour, et le vecteur EXIGE que ce
//     cas soit vu.
//  2. IL SE LIT, dans les quatre ciels, avec la formule de verify:contraste :
//     l'horloge contre son contour (admis par Understanding 1.4.3, mesure contre
//     lui), le deux-points aussi, les puces de date et de fuseau contre leur fond
//     COMPOSE sur la bande la plus claire. C'est ICI que l'horloge du ciel est
//     jugee : la sonde generale de verify:contraste l'ecarte nommement, parce
//     qu'un fond en degrade lui est invisible. Temoin : le jour, les chiffres
//     contre la bande la plus claire, sans contour, doivent sortir SOUS le seuil.
//  3. IL BOUGE ET S'ARRETE : les nuages derivent en mouvement permis (la couche
//     glisse en `transform` depuis le lot 1d, la position du masque avant),
//     s'arretent sous reduced-motion et quand la fenetre est cachee
//     (`visibilitychange`), et repartent quand elle revient.
//  4. IL TIENT AUX BORNES DE LA FENETRE (1024 x 700, 1440 x 900, 2560 x 1440) :
//     rien ne deborde, l'horloge ne sort pas de sa colonne, et le registre des
//     agents reste atteint.
//  5. SES DEUX GESTES NEUFS, qui etaient des textes inertes : "Planning ->"
//     ouvre l'onglet Planning ; "Boite ->" ouvre Gmail dehors (repli navigateur
//     `window.open` ; le chemin Tauri `openUrl` n'est pas mesure ici).
//
// ZERO QUOTA, ZERO RESEAU : doublure d'enfant, fixtures agenda / gmail / usage.
// Usage : node verify/ciel.verif.mjs   (le levier est joue en interne)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startPreview, launchPage, makeCheck } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const OUT = "verify/captures/ciel";
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f.endsWith(".png")) fs.rmSync(path.join(OUT, f));

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-ciel-"));
const AGENDA = path.join(WS, "agenda-fixture.json");
fs.copyFileSync(path.resolve("sidecar/test/agenda-fixture.json"), AGENDA);
const USAGE = path.join(WS, "usage.json");
fs.writeFileSync(
  USAGE,
  JSON.stringify({
    limits: [
      { kind: "session", group: "session", percent: 68, severity: "normal", resets_at: "2026-09-08T20:10:00.000+00:00", scope: null, is_active: true },
      { kind: "weekly_all", group: "weekly", percent: 24, severity: "normal", resets_at: "2026-09-15T05:59:59.000+00:00", scope: null, is_active: false },
    ],
  }),
);

const pont = await demarrerPontDeTest({
  workspace: WS,
  env: {
    ROSTER_CHILD_PATH: ENFANT,
    BERLIOZ_AGENDA_FIXTURE: AGENDA,
    BERLIOZ_GMAIL_FIXTURE: path.resolve("sidecar/test/gmail-fixture.json"),
    BERLIOZ_OAUTH_CLIENT: path.resolve("sidecar/test/agenda-client-fake.json"),
    BERLIOZ_USAGE_FIXTURE: USAGE,
  },
});
// Le ciel vit dans l'accueil, qui ne s'ouvre qu'avec au moins un agent.
for (const [slug, name] of [
  ["vigie", "Vigie"],
  ["claudette", "Claudette"],
]) {
  await pont.rpc("agent.create", { slug, name, description: "decor du ciel", allowed_tools: ["Read"], claude_md: `# ${name}\n` });
}
const srv = await startPreview({ command: pont.viteCommand() });

// Visibilite pilotable (le navigateur de test est toujours "visible").
const VISIBILITE = () => {
  let v = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
  Object.defineProperty(document, "hidden", { configurable: true, get: () => v === "hidden" });
  window.__cacher = (c) => {
    v = c ? "hidden" : "visible";
    document.dispatchEvent(new Event("visibilitychange"));
  };
};

const epingle = (h) => String(new Date(2026, 8, 8, h, 0, 0).getTime());

async function ouvrir({ heure = 16, mouvement = "reduce", sabotage = null, taille = { width: 1440, height: 900 } } = {}) {
  const s = await launchPage({
    device: taille,
    reducedMotion: mouvement,
    initStorage: {
      "roster:horloge-epinglee": epingle(heure),
      ...(sabotage ? { "roster:ui-sabotage": sabotage } : {}),
    },
    init: VISIBILITE,
  });
  await s.page.goto(srv.baseUrl, { waitUntil: "domcontentloaded" });
  // Le tableau de bord n'existe qu'une fois l'application prete ; le rideau,
  // lui, se retire juste apres. On attend les deux.
  await s.page.waitForFunction(
    () => !!document.querySelector('[data-surface="tableau-de-bord"]') && !document.querySelector('[data-surface="rideau"]'),
    null,
    { timeout: 30_000 },
  );
  return s;
}

// Mesures faites DANS la page, sur les styles calcules.
const MESURE = () => {
  const lum = (c) => {
    const [r, g, b] = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const rapport = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100;
  };
  const rgba = (c) => c.match(/\d+(\.\d+)?/g).map(Number);
  const compose = (haut, bas) => {
    const [r, g, b, a = 1] = rgba(haut);
    const [R, G, B] = rgba(bas);
    return `rgb(${Math.round(R + a * (r - R))}, ${Math.round(G + a * (g - G))}, ${Math.round(B + a * (b - B))})`;
  };
  const ciel = document.querySelector('[data-surface="tableau-de-bord"]');
  const cs = getComputedStyle(ciel);
  // Les bandes REELLEMENT peintes : celles du degrade calcule, ou la couleur
  // pleine de la nuit.
  const bandes = cs.backgroundImage !== "none" ? [...new Set(cs.backgroundImage.match(/rgba?\([^)]*\)/g))] : [cs.backgroundColor];
  const claire = bandes.reduce((m, c) => (lum(c) > lum(m) ? c : m), bandes[0]);
  const heure = document.querySelector(".rk-ciel-heure");
  const hs = getComputedStyle(heure);
  const contour = hs.textShadow.match(/rgba?\([^)]*\)/)?.[0] ?? null;
  const deuxPoints = getComputedStyle(document.querySelector(".rk-ciel-deux-points")).color;
  const puces = [...document.querySelectorAll(".rk-ciel-puce")].map((p) => {
    const ps = getComputedStyle(p);
    return { texte: p.textContent, rapport: rapport(ps.color, compose(ps.backgroundColor, claire)) };
  });
  const nuages = getComputedStyle(document.querySelector(".rk-ciel-nuages-1"));
  return {
    etat: ciel.getAttribute("data-ciel"),
    bandes,
    etoile: getComputedStyle(document.querySelector(".rk-ciel-etoiles")).backgroundColor,
    chiffresContour: contour ? rapport(hs.color, contour) : null,
    deuxPointsContour: contour ? rapport(deuxPoints, contour) : null,
    chiffresSansContour: rapport(hs.color, claire),
    puces,
    nuages: { nom: nuages.animationName, etat: nuages.animationPlayState, position: nuages.transform },
  };
};

// ---------------------------------------------------------------------------
// 1 et 2 - quatre heures, quatre ciels, et chacun se lit
// ---------------------------------------------------------------------------
const ATTENDUS = [
  [7, "aube", "rgb(56, 48, 106)"],
  [16, "jour", "rgb(93, 154, 224)"],
  [19, "crepuscule", "rgb(26, 16, 48)"],
  [23, "nuit", "rgb(21, 20, 18)"],
];
for (const [heure, etat, premiereBande] of ATTENDUS) {
  const s = await ouvrir({ heure });
  try {
    const m = await s.page.evaluate(MESURE);
    check(
      m.etat === etat && m.bandes.includes(premiereBande),
      `${String(heure).padStart(2, "0")} h : ciel "${m.etat}" peint en ${m.bandes.length} bande(s), dont ${premiereBande} (attendu "${etat}")`,
    );
    check(
      m.chiffresContour >= 3 && m.deuxPointsContour >= 3,
      `${etat} : chiffres contre leur contour ${m.chiffresContour}:1, deux-points ${m.deuxPointsContour}:1 (seuil grand texte 3:1)`,
    );
    check(
      m.puces.length === 2 && m.puces.every((p) => p.rapport >= 4.5),
      `${etat} : puces date et fuseau contre leur fond compose sur la bande la plus claire : ${m.puces.map((p) => `${p.rapport}:1`).join(", ")} (seuil 4,5:1)`,
    );
    if (etat === "nuit") check(m.etoile !== "rgba(0, 0, 0, 0)", `nuit : les etoiles sont peintes (${m.etoile})`);
    if (etat === "jour") {
      check(m.etoile === "rgba(0, 0, 0, 0)", `jour : aucune etoile (${m.etoile})`);
      // TEMOIN de la mesure 2 : sans le contour, la bande la plus claire ne
      // tient pas le seuil. Si ce check tombait, le contour ne porterait rien.
      check(m.chiffresSansContour < 3, `TEMOIN jour : les chiffres contre la bande la plus claire, SANS contour, sortent sous le seuil (${m.chiffresSansContour}:1)`);
      await s.page.screenshot({ path: path.join(OUT, "ciel-jour-1440.png") });
    }
    if (etat === "nuit") await s.page.screenshot({ path: path.join(OUT, "ciel-nuit-1440.png") });
    check(s.consoleErrors.length === 0, `${etat} : aucune erreur console ${s.consoleErrors.join(" | ")}`);
  } finally {
    await s.close();
  }
}

// TEMOIN de la mesure 1 : le levier fige le ciel sur le jour. A 23 h, le check
// honnete ("ciel de nuit") serait donc faux - le vecteur exige de le voir.
{
  const s = await ouvrir({ heure: 23, sabotage: "ciel-toujours-jour" });
  try {
    const m = await s.page.evaluate(MESURE);
    check(m.etat === "jour", `SOUS LEVIER ciel-toujours-jour, a 23 h le ciel reste "${m.etat}" : le check de la nuit SAIT ROUGIR`);
  } finally {
    await s.close();
  }
}

// ---------------------------------------------------------------------------
// 3 - le mouvement, et son arret
// ---------------------------------------------------------------------------
{
  const s = await ouvrir({ mouvement: "reduce" });
  try {
    const m = await s.page.evaluate(MESURE);
    check(m.nuages.nom === "none", `mouvement reduit : les nuages ne derivent pas (animation ${m.nuages.nom})`);
  } finally {
    await s.close();
  }
}
{
  const s = await ouvrir({ mouvement: "no-preference" });
  try {
    const a = await s.page.evaluate(MESURE);
    await s.page.waitForTimeout(700);
    const b = await s.page.evaluate(MESURE);
    check(
      a.nuages.nom === "rk-ciel-derive-1" && a.nuages.etat === "running" && a.nuages.position !== b.nuages.position,
      `mouvement permis : les nuages DERIVENT (${a.nuages.nom}, ${a.nuages.etat}, ${a.nuages.position} puis ${b.nuages.position})`,
    );
    await s.page.evaluate(() => window.__cacher(true));
    await s.page.waitForTimeout(150);
    const c = await s.page.evaluate(MESURE);
    await s.page.waitForTimeout(500);
    const d = await s.page.evaluate(MESURE);
    check(
      c.nuages.etat === "paused" && c.nuages.position === d.nuages.position,
      `fenetre cachee : les nuages s'arretent (${c.nuages.etat}, position figee ${c.nuages.position})`,
    );
    await s.page.evaluate(() => window.__cacher(false));
    await s.page.waitForTimeout(150);
    const e = await s.page.evaluate(MESURE);
    check(e.nuages.etat === "running", `fenetre de nouveau visible : les nuages repartent (${e.nuages.etat})`);
  } finally {
    await s.close();
  }
}

// ---------------------------------------------------------------------------
// 4 - les bornes de la fenetre
// ---------------------------------------------------------------------------
for (const taille of [
  { width: 1024, height: 700 },
  { width: 1440, height: 900 },
  { width: 2560, height: 1440 },
]) {
  const s = await ouvrir({ taille });
  try {
    const g = await s.page.evaluate(() => {
      const r = (el) => el.getBoundingClientRect();
      const heure = document.querySelector(".rk-ciel-heure");
      const cartes = [...document.querySelectorAll(".rk-ciel-carte")].map(r);
      const colonne = r(document.querySelector(".rk-ciel-horloge"));
      const premierAgent = document.querySelector('[data-surface="accueil"] button [class*="uppercase"]')?.closest("button");
      return {
        debordPage: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        heureDeborde: heure.scrollWidth - heure.clientWidth,
        heureDroite: r(heure).right,
        colonneDroite: colonne.right,
        premiereCarteGauche: cartes[0]?.left ?? null,
        cartes: cartes.length,
        hauteurCiel: Math.round(r(document.querySelector('[data-surface="tableau-de-bord"]')).height),
        agentBas: premierAgent ? Math.round(r(premierAgent).bottom) : null,
        vh: innerHeight,
      };
    });
    const tag = `${taille.width}x${taille.height}`;
    check(g.debordPage <= 0, `${tag} : la page ne deborde pas (${g.debordPage} px)`);
    check(
      g.heureDeborde <= 0 && g.heureDroite <= (g.premiereCarteGauche ?? Infinity),
      `${tag} : l'horloge tient dans sa colonne, sans toucher la carte voisine (debord ${g.heureDeborde} px ; bord ${Math.round(g.heureDroite)} <= carte ${Math.round(g.premiereCarteGauche)})`,
    );
    check(g.cartes === 2, `${tag} : les deux cartes sont posees sur le ciel (${g.cartes})`);
    check(
      g.agentBas !== null && g.agentBas <= g.vh,
      `${tag} : le registre des agents reste atteint sous le ciel (ciel ${g.hauteurCiel} px, premier agent jusqu'a ${g.agentBas} px sur ${g.vh})`,
    );
    if (taille.width === 1024) await s.page.screenshot({ path: path.join(OUT, "ciel-1024x700.png") });
  } finally {
    await s.close();
  }
}

// ---------------------------------------------------------------------------
// 5 - les deux gestes neufs : "Boite ->" et "Planning ->"
// ---------------------------------------------------------------------------
{
  const s = await ouvrir();
  try {
    // "Boite ->" ouvre Gmail DEHORS. Hors bureau, `openUrl` de Tauri echoue et
    // le composant se replie sur window.open : c'est ce repli qu'on enregistre.
    // Le chemin Tauri lui-meme n'est pas mesure par ce vecteur.
    await s.page.evaluate(() => {
      window.__ouvertures = [];
      window.open = (...a) => {
        window.__ouvertures.push(a);
        return null;
      };
    });
    const tdb = s.page.locator('[data-surface="tableau-de-bord"]');
    await tdb.getByRole("button", { name: "Boîte →" }).click();
    const ouvertures = await s.page
      .waitForFunction(() => window.__ouvertures.length > 0 && window.__ouvertures, null, { timeout: 5_000 })
      .then((h) => h.jsonValue())
      .catch(() => []);
    check(
      ouvertures.length === 1 && ouvertures[0][0] === "https://mail.google.com/mail/u/0/#inbox" && ouvertures[0][1] === "_blank",
      `"Boîte →" ouvre la boite Gmail dans un nouvel onglet (${JSON.stringify(ouvertures)})`,
    );
    await tdb.getByRole("button", { name: "Planning →" }).click();
    const ouvert = await s.page
      .waitForFunction(() => !!document.querySelector('[data-surface="planning"]'), null, { timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    check(ouvert, `"Planning →" ouvre l'onglet Planning`);
  } finally {
    await s.close();
  }
}

srv.stop();
pont.arreter();
fs.rmSync(WS, { recursive: true, force: true });
done();
