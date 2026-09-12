// VECTEUR DU CIEL DE L'ACCUEIL - refonte V7, lot 1a.
//
// CE QU'IL JUGE, et pourquoi chacun a son temoin.
//  1. LE CIEL SUIT L'HEURE DU POSTE : quatre heures epinglees, quatre etats, et
//     leurs bandes reellement peintes. Temoin : sous le levier
//     `ciel-toujours-jour`, 23 h rend un ciel de jour, et le vecteur EXIGE que ce
//     cas soit vu.
//  2. CE QUI SE LIT, ET CE QUI N'EST PLUS GARANTI (revu le 12/09/2026).
//     Les puces de date et de fuseau tiennent 4,5:1 contre leur fond COMPOSE sur
//     la bande la plus claire : elles ont un fond opaque a elles, c'est une vraie
//     exigence et elle est maintenue.
//     LA GRANDE HORLOGE, ELLE, N'A PLUS DE SEUIL. Elle portait un contour dur de
//     2 px qui lui servait de fond (admis par Understanding 1.4.3) et ce vecteur
//     exigeait 3:1 contre lui. Matteo a retire ce contour le 12/09 (retouches
//     d'accueil, point 5), SANS reserve de contraste : l'horloge s'appuie sur son
//     ombre portee, et une ombre DECALEE ne compte pas pour WCAG. Le check de
//     contraste de l'horloge est donc remplace par (a) une MESURE SANS SEUIL, qui
//     garde le chiffre dans la trace, et (b) une exigence de FORME sur l'ombre,
//     qui elle sait rougir - c'est elle qui empeche le contour de revenir par
//     accident, ou l'ombre de disparaitre en silence.
//  3. IL BOUGE ET S'ARRETE : les nuages derivent en mouvement permis (la couche
//     glisse en `transform` depuis le lot 1d, la position du masque avant),
//     s'arretent sous reduced-motion et quand la fenetre est cachee
//     (`visibilitychange`), et repartent quand elle revient.
//  4. IL TIENT AUX BORNES DE LA FENETRE (1024 x 700, 1440 x 900, 2560 x 1440) :
//     rien ne deborde, l'horloge ne sort pas de sa colonne, et le registre des
//     agents reste atteint.
//  5. SES DEUX GESTES, qui etaient des textes inertes avant le lot 1a et qui
//     mènent DEHORS tous les deux depuis le 12/09 : "Boite ->" ouvre Gmail,
//     "Planning ->" ouvre l'agenda Google (il ouvrait l'onglet Planning de
//     Berlioz - retouches d'accueil, point 2). Mesure du repli navigateur
//     `window.open` ; le chemin Tauri `openUrl` n'est pas mesure ici.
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
  // L'OMBRE TELLE QU'ELLE EST PEINTE. On ne cherche plus "le contour" : on COMPTE
  // les ombres posees sur les chiffres. Une seule = l'ombre portee, l'etat voulu
  // depuis le 12/09. Neuf = le contour de 2 px en huit directions est revenu.
  // Compter est ce qui sait rougir dans les DEUX sens : une ombre de plus comme
  // une ombre de moins.
  const ombres = (hs.textShadow.match(/rgba?\([^)]*\)/g) ?? []).length;
  // LA TEINTE VOULUE, LUE SOUS SA FORME CALCULEE, par une sonde posee dans le
  // ciel - le meme patron que la sonde orange des autres vecteurs. Lire la
  // variable au texte (`getPropertyValue`) rendrait la valeur DECLAREE,
  // "rgba(23, 52, 92, .9)", quand `textShadow` rend la forme calculee,
  // "rgba(23, 52, 92, 0.9)" : la comparaison echouerait sur un point decimal et
  // j'aurais eu un rouge qui ne parle pas de l'ecran.
  const sonde = document.createElement("i");
  sonde.style.color = "var(--ciel-ombre-horloge)";
  ciel.append(sonde);
  const ombreVoulue = getComputedStyle(sonde).color;
  sonde.remove();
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
    ombres,
    ombreTexte: hs.textShadow,
    ombreVoulue,
    chiffresSurClaire: rapport(hs.color, claire),
    deuxPointsSurClaire: rapport(deuxPoints, claire),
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
    // LA FORME DE L'OMBRE, ET ELLE SAIT ROUGIR DANS LES DEUX SENS : une ombre de
    // plus (le contour de 2 px revenu par megarde, qui en poserait neuf) comme
    // une ombre de moins (l'horloge posee a plat sur le degrade).
    check(
      m.ombres === 1 && m.ombreTexte.includes("6px 6px") && m.ombreVoulue !== "" && m.ombreTexte.includes(m.ombreVoulue),
      `${etat} : l'horloge porte UNE SEULE ombre, le decalage dur de 6 px a la teinte de l'heure (${m.ombres} ombre(s) : ${m.ombreTexte})`,
    );
    // RELEVE SANS SEUIL, et le dire est le but. Le contour est parti le 12/09
    // sans reserve de contraste (decision de Matteo) : ces ratios sont SOUS 3:1
    // sur les ciels clairs. Ce n'est pas un defaut a corriger, c'est un arbitrage
    // a garder sous les yeux - et le jour ou quelqu'un voudra y revenir, le
    // chiffre sera dans la trace au lieu d'etre a recalculer. L'assertion ne
    // porte donc que sur le fait d'avoir su MESURER : un releve a zero (sonde
    // cassee, selecteur perime) rougit au lieu de passer pour un releve flatteur.
    check(
      m.chiffresSurClaire > 0 && m.deuxPointsSurClaire > 0,
      `${etat} : RELEVE SANS SEUIL - chiffres ${m.chiffresSurClaire}:1, deux-points ${m.deuxPointsSurClaire}:1 contre la bande la plus claire (aucun seuil exige depuis le retrait du contour)`,
    );
    check(
      m.puces.length === 2 && m.puces.every((p) => p.rapport >= 4.5),
      `${etat} : puces date et fuseau contre leur fond compose sur la bande la plus claire : ${m.puces.map((p) => `${p.rapport}:1`).join(", ")} (seuil 4,5:1)`,
    );
    if (etat === "nuit") check(m.etoile !== "rgba(0, 0, 0, 0)", `nuit : les etoiles sont peintes (${m.etoile})`);
    if (etat === "jour") {
      check(m.etoile === "rgba(0, 0, 0, 0)", `jour : aucune etoile (${m.etoile})`);
      // LE TEMOIN DU CONTOUR A ETE RETIRE ICI LE 12/09, ET IL FAUT DIRE POURQUOI
      // PLUTOT QUE DE LE VOIR DISPARAITRE DU COMPTE. Il exigeait que les chiffres
      // passent SOUS le seuil sans contour - c'etait ce qui prouvait que le
      // contour portait quelque chose. Le contour n'existe plus (decision de
      // Matteo, sans reserve de contraste) : ce temoin n'a plus de garantie a
      // soutenir, et le maintenir reviendrait a exiger que l'horloge reste
      // illisible, ce qui n'est la volonte de personne. Le chiffre qu'il portait
      // n'est pas perdu : il est releve sans seuil, pour les quatre ciels, par le
      // check RELEVE SANS SEUIL ci-dessus, et par C5' de src/lib/ciel.test.mjs.
    }
    // LES QUATRE CIELS AU JEU DE CAPTURES (demande de Matteo du 12/09, point 5).
    // Seuls le jour et la nuit etaient pris. L'aube et le crepuscule sont
    // justement les deux ciels ou une horloge sans contour se juge le plus mal a
    // l'intuition - leurs bandes vont du sombre au clair sur la meme hauteur, et
    // les chiffres traversent les deux. Ca se tranche a la recette, sur l'image,
    // pas ici sur un ratio.
    await s.page.screenshot({ path: path.join(OUT, `ciel-${etat}-1440.png`) });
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
    // "PLANNING ->" OUVRE L'AGENDA GOOGLE DEHORS depuis le 12/09 (retouches
    // d'accueil, point 2). Il ouvrait l'onglet Planning de Berlioz : les deux
    // liens de cette meme carte menaient donc a deux endroits de nature
    // differente, l'un dans l'application et l'autre au dehors. L'onglet Planning
    // n'a rien perdu au change - il reste dans la barre haute, sa seule porte en
    // propre, et c'est par la que verify/berlioz-surfaces l'atteint deja
    // (ongletHaut(page, "Planning")).
    await tdb.getByRole("button", { name: "Planning →" }).click();
    const deux = await s.page
      .waitForFunction(() => window.__ouvertures.length > 1 && window.__ouvertures, null, { timeout: 5_000 })
      .then((h) => h.jsonValue())
      .catch(() => []);
    check(
      deux.length === 2 && deux[1][0] === "https://calendar.google.com/calendar/u/0/r" && deux[1][1] === "_blank",
      `"Planning →" ouvre l'agenda Google dans un nouvel onglet (${JSON.stringify(deux)})`,
    );
    // LA SECONDE MOITIE, sans laquelle la premiere ne dit pas grand-chose : le
    // lien ne doit PLUS ouvrir l'onglet interne au passage. Un lien qui ferait
    // les deux passerait le check ci-dessus sans que le geste ait change.
    const planningOuvert = await s.page.evaluate(() => !!document.querySelector('[data-surface="planning"]'));
    check(!planningOuvert, `"Planning →" n'ouvre plus l'onglet Planning de Berlioz (onglet ouvert : ${planningOuvert})`);
  } finally {
    await s.close();
  }
}

srv.stop();
pont.arreter();
fs.rmSync(WS, { recursive: true, force: true });
done();
