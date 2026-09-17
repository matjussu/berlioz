// VECTEUR DE LA REGLETTE DE LIENS DE L'ACCUEIL - ordre 2026-09-15-2106, sous-lot 2 (15/09).
//
//   node verify/reglette-liens.verif.mjs          (pnpm verify:reglette)
//   ROSTER_SABOTAGE=reglette-lien-inerte node verify/reglette-liens.verif.mjs
//
// CE QU'IL JUGE (decisions de Matteo du 15/09 au soir, maquette « accueil retenu »).
//  A. LA PORTE ET LA PLACE. `data-surface="reglette-liens"` est rendue dans l'accueil,
//     JUSTE AU-DESSUS de la flotte : sa voisine suivante dans le DOM est `[data-flotte]`
//     et la precedente la charniere des decisions. Le bas de la reglette est le haut de
//     la flotte au pixel pres, et en etat ordinaire (charniere vide, rien n'attend) le
//     haut de la reglette est le bas du ciel. La flotte n'a plus ni marge ni filet haut :
//     c'est le filet bas de la reglette qui separe.
//  B. LA LISTE. Les liens du module `src/lib/liens-utiles.mjs`, dans son ordre, avec
//     leur nom, et l'etiquette « Liens » en tete. La liste attendue est LUE dans le
//     module, pas recopiee ici : Matteo donnera la vraie liste a la recette, et changer
//     la liste ne doit pas faire rougir le vecteur sur une decision. Une preuve sur zero
//     lien rougit (le module doit en porter au moins un, et l'ecran autant que lui).
//  C. LES LOGOS. Chaque lien porte un svg de 14 px. Meme regle que icones-provider.tsx :
//     une marque chromatique garde sa couleur officielle (table COULEUR_OFFICIELLE), une
//     marque quasi-noire et le glyphe neutre suivent la couleur du texte.
//  D. LE GESTE. Chaque clic atteint `ouvrirDehors` avec l'URL EXACTE du module. Hors
//     bureau, `openUrl` de Tauri echoue et `ouvrirDehors` se replie sur window.open :
//     c'est ce repli qu'on enregistre, comme verify:ciel pour « Boite -> ». Le chemin
//     Tauri n'est PAS mesure ici. Et un clic n'ouvre aucune surface de l'application.
//  E. LA FORME, sur les boites RENDUES : 44 px de haut, 40 sous 800 px de hauteur de
//     fenetre ; fond --rk-panel, filet bas de 1 px --rk-rule ; la rangee du ciel porte
//     56 / 52 px de padding vertical, 36 / 32 sous 800 px. Nom et etiquette a 4,5:1 au
//     moins sur le fond, en clair et en sombre.
//  F. LA FENETRE MINIMALE 1024 x 700, DEBORDEMENT (ordre 2026-09-17-1700). A huit liens la
//     liste deborde : INVARIANT ORDRE DE SACRIFICE, rien ne se comprime (F1) ; la piste
//     absorbe le debord, la page ne deborde pas et le premier agent reste atteint (F2) ; la
//     liste deborde bien de la piste (F3) ; au repos le chevron « suivant » est offert et le
//     « precedent » masque, des liens sont hors-champ a droite (F4) ; un clic a droite revele
//     un lien cache et fait apparaitre le « precedent » (F5) ; en pageant jusqu'au bout, le
//     dernier lien est atteint et le « suivant » se retire (F6). Le geste (D) revele chaque
//     lien avant de le cliquer, comme un usager par les chevrons.
//  G. 0 erreur console.
//  H. 1600 x 900 : les huit liens tiennent, aucun chevron ne s'affiche (l'etat symetrique de F).
//  RELEVE SANS SEUIL a 1536 x 793, la fenetre agrandie de Matteo : hauteurs du ciel, de
//  la reglette et de la flotte, et si la flotte defile avec cinq agents. Repere de la
//  maquette : ciel 351, reglette 40, flotte 330, cinq lignes de 66 sans defilement. Le
//  contenu du ciel depend des donnees : c'est un chiffre a lire, pas un seuil.
//  Il ne juge pas le pixel (D8, lot 7). Captures pour lecture : verify/captures/reglette/.
//
// FALSIFICATION (levier de src/lib/uiSabotage.ts) :
//   ROSTER_SABOTAGE=reglette-lien-inerte -> D « les clics atteignent ouvrirDehors » ROUGIT,
//   et lui seul.
//
// ZERO QUOTA : pont de test isole, doublure d'enfant, agents crees par le verbe du produit.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startPreview, launchPage, makeCheck, gotoWithRetry, settle } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { LIENS_UTILES } from "../src/lib/liens-utiles.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();

// LES LEVIERS DE CE VECTEUR N'EXISTENT QUE DANS LA PAGE. Meme garde que
// reglages-hub.verif.mjs : la variable est retiree de l'environnement avant de charger
// le moteur, et un nom connu NI du moteur NI de la page arrete le run - un levier qui
// ne s'active pas produirait un faux vert. Temoin de lecture du catalogue : il doit
// contenir le levier de ce vecteur.
const SABOTAGE = process.env.ROSTER_SABOTAGE ?? "";
delete process.env.ROSTER_SABOTAGE;
const { SABOTAGES } = await import("../sidecar/src/sabotage.mjs");
const CATALOGUE_UI = [
  ...fs.readFileSync(path.join(RACINE, "src/lib/uiSabotage.ts"), "utf8").matchAll(/^ {2}"([a-z0-9-]+)":/gm),
].map((m) => m[1]);
if (!CATALOGUE_UI.includes("reglette-lien-inerte")) {
  throw new Error(`catalogue des leviers de la page illisible (${CATALOGUE_UI.length} nom(s) lus) : run interrompu`);
}
const NOMS = SABOTAGE.split(",").map((x) => x.trim()).filter(Boolean);
const INCONNUS = NOMS.filter((x) => !Object.hasOwn(SABOTAGES, x) && !CATALOGUE_UI.includes(x));
if (INCONNUS.length) {
  throw new Error(
    `ROSTER_SABOTAGE : levier(s) inconnu(s) du moteur ET de la page : ${INCONNUS.join(", ")}. ` +
      `Run interrompu : un levier qui ne s'active pas produirait un faux vert.`,
  );
}
const SABOTAGE_PONT = NOMS.filter((x) => Object.hasOwn(SABOTAGES, x)).join(",");
if (SABOTAGE) console.log(`[SABOTAGE] page=${SABOTAGE} pont=${SABOTAGE_PONT || "(aucun)"}`);

const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-reglette-"));
const OUT = "verify/captures/reglette";
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f.endsWith(".png")) fs.rmSync(path.join(OUT, f));

const pont = await demarrerPontDeTest({
  workspace: WS,
  sabotage: SABOTAGE_PONT || null,
  env: { ROSTER_CHILD_PATH: ENFANT, ROSTER_WATCHDOG_GRACE_MS: "60000" },
});
// Cinq agents, comme la maquette : le releve de 1536 x 793 parle de cinq lignes.
for (const [slug, name] of [
  ["jarvis", "Jarvis"],
  ["claudette", "Claudette"],
  ["dev", "Dev"],
  ["intendance", "Intendance"],
  ["main", "Main"],
]) {
  await pont.rpc("agent.create", { slug, name, description: "decor de la reglette", allowed_tools: ["Read"], claude_md: `# ${name}\n` });
}
const srv = await startPreview({ command: pont.viteCommand() });

async function ouvrir({ taille, theme = "clair" }) {
  const s = await launchPage({
    device: taille,
    reducedMotion: "reduce",
    initStorage: { "berlioz.theme": theme, ...(SABOTAGE ? { "roster:ui-sabotage": SABOTAGE } : {}) },
  });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  await s.page.waitForFunction(
    () =>
      !document.querySelector('[data-surface="rideau"]') &&
      document.querySelectorAll("[data-flotte] [data-agent]").length === 5,
    null,
    { timeout: 30_000 },
  );
  await settle(s.page, { extraMs: 300 });
  return s;
}

/** Ce que la reglette et ses voisines rendent. Observe, ne juge pas. */
const RELEVE = () => {
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (css) => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = "#000";
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (fg, bg) => {
    const c = [0, 1, 2].map((i) => fg[3] * fg[i] + (1 - fg[3]) * bg[i]);
    const x = lum(c);
    const y = lum(bg);
    return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100;
  };
  // Les jetons, lus sous leur forme CALCULEE par une sonde posee dans la reglette.
  const reglette = document.querySelector('[data-surface="reglette-liens"]');
  const jeton = (nom) => {
    if (!reglette) return null;
    const i = document.createElement("i");
    i.style.color = `var(${nom})`;
    reglette.append(i);
    const c = getComputedStyle(i).color;
    i.remove();
    return rgba(c).join(",");
  };
  const boite = (e) => {
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { top: r.top, bas: r.bottom, gauche: r.left, droite: r.right, haut: r.height };
  };
  const flotte = document.querySelector("[data-flotte]");
  const rangee = document.querySelector(".rk-ciel-rangee");
  const rs = reglette ? getComputedStyle(reglette) : null;
  const fs = flotte ? getComputedStyle(flotte) : null;
  const fond = rs ? rgba(rs.backgroundColor) : [0, 0, 0, 0];
  const etiquette = reglette?.querySelector("[data-etiquette]") ?? null;
  const lignes = document.querySelector(".rk-flotte-lignes");
  // La PISTE est le cadre visible qui defile ; un lien est « dedans » quand il tient
  // entierement dans elle, pas sous les chevrons. Un chevron est « visible » quand il
  // n'est pas masque (attribut hidden -> display:none, largeur nulle).
  const piste = reglette?.querySelector("[data-reglette-piste]") ?? null;
  const pisteRect = piste ? piste.getBoundingClientRect() : null;
  const chevron = (sel) => {
    const b = reglette?.querySelector(sel) ?? null;
    if (!b) return { present: false, visible: false };
    const r = b.getBoundingClientRect();
    return { present: true, visible: !b.hidden && r.width > 0 && r.height > 0 };
  };
  return {
    present: !!reglette,
    dansAccueil: !!reglette?.closest('[data-surface="accueil"]'),
    suivanteEstFlotte: !!reglette?.nextElementSibling?.matches("[data-flotte]"),
    precedenteEstCharniere: !!reglette?.previousElementSibling?.matches("[data-charniere]"),
    reglette: boite(reglette),
    ciel: boite(document.querySelector('[data-surface="tableau-de-bord"]')),
    flotte: boite(flotte),
    premiereLigne: boite(document.querySelector("[data-flotte] [data-agent]")),
    flotteMarge: fs?.marginTop ?? null,
    flotteFiletHaut: fs?.borderTopWidth ?? null,
    fond: fond.join(","),
    fondAttendu: jeton("--rk-panel"),
    filetBas: rs ? `${rs.borderBottomWidth} ${rs.borderBottomStyle} ${rgba(rs.borderBottomColor).join(",")}` : null,
    filetAttendu: `1px solid ${jeton("--rk-rule")}`,
    rangeePadding: rangee ? `${getComputedStyle(rangee).paddingTop} ${getComputedStyle(rangee).paddingBottom}` : null,
    etiquette: etiquette ? { texte: etiquette.textContent.trim(), ratio: ratio(rgba(getComputedStyle(etiquette).color), fond) } : null,
    liens: [...(reglette?.querySelectorAll("button[data-lien]") ?? [])].map((b) => {
      const svg = b.querySelector("svg");
      const nom = b.querySelector("[data-nom]");
      const r = b.getBoundingClientRect();
      const trace = svg?.querySelector("path");
      const ts = trace ? getComputedStyle(trace) : null;
      return {
        id: b.dataset.lien,
        nom: nom?.textContent.trim() ?? "",
        logo: svg ? `${Math.round(svg.getBoundingClientRect().width)}x${Math.round(svg.getBoundingClientRect().height)}` : null,
        // La couleur que le trace PEINT : le remplissage, ou le trait pour un glyphe au trait.
        peint: ts ? rgba(ts.fill !== "none" ? ts.fill : ts.stroke).join(",") : null,
        texte: rgba(getComputedStyle(b).color).join(","),
        ratio: nom ? ratio(rgba(getComputedStyle(nom).color), fond) : 0,
        coupe: b.scrollWidth > b.clientWidth + 1,
        dedans: !!pisteRect && r.left >= pisteRect.left - 0.5 && r.right <= pisteRect.right + 0.5,
      };
    }),
    piste: boite(piste),
    // La piste deborde quand son contenu est plus large que son cadre visible.
    deborde: piste ? piste.scrollWidth - piste.clientWidth > 1 : null,
    chevronSuivant: chevron("[data-reglette-suivant]"),
    chevronPrecedent: chevron("[data-reglette-precedent]"),
    debordPage: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    flotteDefile: lignes ? lignes.scrollHeight > lignes.clientHeight + 1 : null,
    vh: innerHeight,
  };
};

const ATTENDUS = LIENS_UTILES.map((l) => l.id);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(1).join(",");
// LES COULEURS ATTENDUES DES LOGOS, par icone. C'est la regle d'icones-provider.tsx
// ecrite comme une attente : une marque chromatique a sa couleur officielle (valeurs de
// l'ordre 2026-09-15-2106), une marque quasi-noire et un glyphe neutre suivent la couleur
// du texte (null). Un lien dont l'icone n'est pas dans cette table n'est pas juge sur sa
// couleur, et le check le dit en clair : la liste de Matteo peut grandir sans faire
// rougir ce vecteur sur une decision.
const COULEUR_OFFICIELLE = {
  github: null,
  vercel: null,
  claude: "#D97757",
  googledrive: "#4285F4",
  whatsapp: "#25D366",
  telegram: "#26A5E4",
  moodle: "#F98012",
  monportail: null,
};

// ---------------------------------------------------------------------------
// 1440 x 900, clair : A, B, C, D, E
// ---------------------------------------------------------------------------
{
  const s = await ouvrir({ taille: { width: 1440, height: 900 } });
  try {
    const m = await s.page.evaluate(RELEVE);
    check(m.present && m.dansAccueil, `A la porte data-surface="reglette-liens" est rendue dans l'accueil (${m.present}, ${m.dansAccueil})`);
    check(
      m.suivanteEstFlotte && m.precedenteEstCharniere,
      `A la reglette est entre la charniere des decisions et la flotte dans le DOM (flotte apres : ${m.suivanteEstFlotte} ; charniere avant : ${m.precedenteEstCharniere})`,
    );
    check(
      !!m.reglette && !!m.flotte && Math.abs(m.reglette.bas - m.flotte.top) <= 0.5,
      `A la flotte colle a la reglette (bas reglette ${m.reglette?.bas}, haut flotte ${m.flotte?.top})`,
    );
    check(
      !!m.reglette && !!m.ciel && Math.abs(m.reglette.top - m.ciel.bas) <= 0.5,
      `A en etat ordinaire, charniere vide, la reglette touche le ciel (bas ciel ${m.ciel?.bas}, haut reglette ${m.reglette?.top})`,
    );
    check(
      m.flotteMarge === "0px" && m.flotteFiletHaut === "0px",
      `A la flotte n'a plus ni marge ni filet haut (marge ${m.flotteMarge}, filet ${m.flotteFiletHaut})`,
    );

    check(ATTENDUS.length > 0, `B le module declare au moins un lien (${ATTENDUS.length})`);
    check(
      JSON.stringify(m.liens.map((l) => l.id)) === JSON.stringify(ATTENDUS),
      `B les liens du module, dans son ordre (${m.liens.map((l) => l.id).join(",")} contre ${ATTENDUS.join(",")})`,
    );
    const nomsFaux = LIENS_UTILES.filter((l, i) => m.liens[i]?.nom !== l.nom).map((l) => l.id);
    check(nomsFaux.length === 0, `B chaque lien porte le nom du module (ecarts : ${nomsFaux.join(",") || "aucun"})`);
    check(m.etiquette?.texte === "Liens", `B l'etiquette de tete dit « Liens » (${m.etiquette?.texte})`);

    const sansLogo = m.liens.filter((l) => l.logo !== "14x14").map((l) => `${l.id}:${l.logo}`);
    check(m.liens.length > 0 && sansLogo.length === 0, `C chaque lien porte un logo de 14 px (ecarts : ${sansLogo.join(" ") || "aucun"})`);
    const jugees = LIENS_UTILES.filter((l) => Object.hasOwn(COULEUR_OFFICIELLE, l.icone));
    const couleursFausses = jugees
      .map((l) => {
        const vu = m.liens.find((x) => x.id === l.id);
        const officielle = COULEUR_OFFICIELLE[l.icone];
        const attendu = officielle ? hex(officielle) : vu?.texte;
        return vu?.peint === attendu ? null : `${l.id}:${vu?.peint} au lieu de ${attendu}`;
      })
      .filter(Boolean);
    const nonJugees = LIENS_UTILES.filter((l) => !Object.hasOwn(COULEUR_OFFICIELLE, l.icone)).map((l) => l.id);
    check(
      jugees.length > 0 && couleursFausses.length === 0,
      `C ${jugees.length} logo(s) juge(s) : marque chromatique a sa couleur officielle, quasi-noire et neutre a la couleur du texte (ecarts : ${couleursFausses.join(" ") || "aucun"} ; non juges, icone hors table : ${nonJugees.join(",") || "aucun"})`,
    );

    check(m.fondAttendu !== null && m.fond === m.fondAttendu, `E fond --rk-panel (${m.fond} ; jeton ${m.fondAttendu})`);
    check(m.filetBas === m.filetAttendu, `E filet bas de 1 px --rk-rule (${m.filetBas} ; attendu ${m.filetAttendu})`);
    check(Math.round(m.reglette?.haut ?? 0) === 44, `E 44 px de haut au-dessus de 800 px de fenetre (${m.reglette?.haut})`);
    check(m.rangeePadding === "56px 52px", `E la rangee du ciel respire : padding vertical ${m.rangeePadding} (attendu 56px 52px)`);
    const illisibles = m.liens.filter((l) => l.ratio < 4.5).map((l) => `${l.id}:${l.ratio}`);
    check(
      (m.etiquette?.ratio ?? 0) >= 4.5 && illisibles.length === 0,
      `E clair : etiquette ${m.etiquette?.ratio}:1 et noms a 4,5:1 au moins (sous le seuil : ${illisibles.join(" ") || "aucun"})`,
    );
    await s.page.mouse.move(1, 1);
    await s.page.screenshot({ path: path.join(OUT, "reglette-clair-1440x900.png") });

    // D - le geste. On enregistre le repli de ouvrirDehors hors bureau.
    await s.page.evaluate(() => {
      window.__ouvertures = [];
      window.open = (...a) => {
        window.__ouvertures.push(a);
        return null;
      };
    });
    for (const id of ATTENDUS) {
      // Un lien peut deborder : on l'amene dans la piste avant de cliquer, comme un usager
      // le ferait par les chevrons. Le geste teste reste le VRAI clic, pas un appel direct.
      await s.page.evaluate((id) => {
        document.querySelector(`[data-surface="reglette-liens"] button[data-lien="${id}"]`)?.scrollIntoView({ inline: "center", block: "nearest" });
      }, id);
      await s.page.waitForTimeout(60);
      await s.page.click(`[data-surface="reglette-liens"] button[data-lien="${id}"]`);
      await s.page.waitForTimeout(120);
    }
    const ouvertures = await s.page
      .waitForFunction((n) => window.__ouvertures.length >= n && window.__ouvertures, ATTENDUS.length, { timeout: 5_000 })
      .then((h) => h.jsonValue())
      .catch(() => s.page.evaluate(() => window.__ouvertures));
    const urls = LIENS_UTILES.map((l) => l.url);
    check(
      ouvertures.length === urls.length && urls.every((u, i) => ouvertures[i]?.[0] === u && ouvertures[i]?.[1] === "_blank"),
      `D les ${urls.length} clics atteignent ouvrirDehors avec l'URL exacte du module, dans un nouvel onglet (${JSON.stringify(ouvertures)})`,
    );
    const interne = await s.page.evaluate(() => ({
      accueil: !!document.querySelector('[data-surface="accueil"]'),
      ouvert: ["panneau-agent", "planning", "graphe", "accueil-projets", "reglages"].filter((x) => document.querySelector(`[data-surface="${x}"]`)),
    }));
    check(
      interne.accueil && interne.ouvert.length === 0,
      `D aucun clic n'ouvre de surface de l'application (accueil : ${interne.accueil} ; ouvertes : ${interne.ouvert.join(",") || "aucune"})`,
    );
    check(s.consoleErrors.length === 0, `G 1440 clair : aucune erreur console ${s.consoleErrors.join(" | ")}`);
  } finally {
    await s.close();
  }
}

// ---------------------------------------------------------------------------
// 1440 x 900, sombre : E en sombre
// ---------------------------------------------------------------------------
{
  const s = await ouvrir({ taille: { width: 1440, height: 900 }, theme: "sombre" });
  try {
    const m = await s.page.evaluate(RELEVE);
    const sombre = await s.page.evaluate(() => document.documentElement.classList.contains("dark"));
    check(sombre, `E le theme sombre est bien pose (classe dark : ${sombre})`);
    check(m.fondAttendu !== null && m.fond === m.fondAttendu, `E sombre : fond --rk-panel (${m.fond} ; jeton ${m.fondAttendu})`);
    check(m.filetBas === m.filetAttendu, `E sombre : filet bas --rk-rule (${m.filetBas} ; attendu ${m.filetAttendu})`);
    const illisibles = m.liens.filter((l) => l.ratio < 4.5).map((l) => `${l.id}:${l.ratio}`);
    check(
      m.liens.length > 0 && (m.etiquette?.ratio ?? 0) >= 4.5 && illisibles.length === 0,
      `E sombre : etiquette ${m.etiquette?.ratio}:1 et noms a 4,5:1 au moins (sous le seuil : ${illisibles.join(" ") || "aucun"})`,
    );
    await s.page.mouse.move(1, 1);
    await s.page.screenshot({ path: path.join(OUT, "reglette-sombre-1440x900.png") });
    check(s.consoleErrors.length === 0, `G 1440 sombre : aucune erreur console ${s.consoleErrors.join(" | ")}`);
  } finally {
    await s.close();
  }
}

// ---------------------------------------------------------------------------
// 1024 x 700 : E sous 800 px, F (debordement et defilement par chevrons)
// ---------------------------------------------------------------------------
{
  const s = await ouvrir({ taille: { width: 1024, height: 700 } });
  try {
    const m0 = await s.page.evaluate(RELEVE);
    check(Math.round(m0.reglette?.haut ?? 0) === 40, `E 40 px de haut sous 800 px de fenetre (${m0.reglette?.haut})`);
    check(m0.rangeePadding === "36px 32px", `E sous 800 px, la rangee du ciel : padding vertical ${m0.rangeePadding} (attendu 36px 32px)`);

    // F1 - INVARIANT ORDRE DE SACRIFICE (spec V7 §2) : rien ne se comprime, jamais. Un lien
    //      « coupe » (scrollWidth > clientWidth) serait un lien ecrase. Le debordement se
    //      resout en cachant des liens entiers, pas en les retrecissant.
    const comprimes = m0.liens.filter((l) => l.coupe).map((l) => l.id);
    check(m0.liens.length > 0 && comprimes.length === 0, `F1 aucun lien n'est comprime a 1024 x 700 (ecrases : ${comprimes.join(" ") || "aucun"})`);
    // F2 - le debordement est absorbe par la piste, pas par la page.
    check(m0.debordPage <= 0, `F2 1024 x 700 : la page ne deborde pas horizontalement (${m0.debordPage} px)`);
    check(
      !!m0.premiereLigne && m0.premiereLigne.bas <= m0.vh,
      `F2 1024 x 700 : le premier agent reste atteint (ciel ${Math.round(m0.ciel?.haut ?? 0)} px, reglette ${m0.reglette?.haut} px, premiere ligne de ${Math.round(m0.premiereLigne?.top ?? 0)} a ${Math.round(m0.premiereLigne?.bas ?? 0)} sur ${m0.vh})`,
    );
    // F3 - a huit liens, la liste deborde de la piste a 1024 (c'est le cas que le controle sert).
    check(m0.deborde === true, `F3 1024 x 700 : la liste deborde de la piste (deborde ${m0.deborde})`);
    // F4 - au repos : le chevron « suivant » est offert, le « precedent » masque ; des liens sont hors-champ a droite.
    check(
      m0.chevronSuivant.present && m0.chevronSuivant.visible && m0.chevronPrecedent.present && !m0.chevronPrecedent.visible,
      `F4 au repos : chevron suivant visible (${m0.chevronSuivant.visible}) et precedent masque (${!m0.chevronPrecedent.visible})`,
    );
    const cachesAvant = m0.liens.filter((l) => !l.dedans).map((l) => l.id);
    check(cachesAvant.length > 0, `F4 au repos, des liens sont hors-champ a droite (${cachesAvant.join(" ") || "aucun"})`);
    await s.page.mouse.move(1, 1);
    await s.page.screenshot({ path: path.join(OUT, "reglette-clair-1024x700.png") });

    // F5 - un clic a droite REVELE un lien qui etait hors-champ ; le chevron « precedent » apparait alors.
    await s.page.click('[data-surface="reglette-liens"] [data-reglette-suivant]');
    await settle(s.page, { extraMs: 250 });
    const m1 = await s.page.evaluate(RELEVE);
    const reveles = cachesAvant.filter((id) => m1.liens.find((l) => l.id === id)?.dedans);
    check(reveles.length > 0, `F5 un clic a droite revele un lien qui etait hors-champ (reveles : ${reveles.join(" ") || "aucun"})`);
    check(m1.chevronPrecedent.present && m1.chevronPrecedent.visible, `F5 apres avoir page, le chevron precedent apparait (${m1.chevronPrecedent.visible})`);
    check(m1.liens.every((l) => !l.coupe), `F5 apres avoir page, toujours aucun lien comprime`);
    check(m1.debordPage <= 0, `F5 apres avoir page, la page ne deborde toujours pas (${m1.debordPage} px)`);

    // F6 - en pageant jusqu'au bout : le dernier lien est atteint et le chevron « suivant » se retire.
    let mEnd = m1;
    for (let i = 0; i < 12 && mEnd.chevronSuivant.visible; i++) {
      await s.page.click('[data-surface="reglette-liens"] [data-reglette-suivant]');
      await settle(s.page, { extraMs: 200 });
      mEnd = await s.page.evaluate(RELEVE);
    }
    const dernier = ATTENDUS[ATTENDUS.length - 1];
    const dernierDedans = !!mEnd.liens.find((l) => l.id === dernier)?.dedans;
    check(
      !mEnd.chevronSuivant.visible && dernierDedans,
      `F6 au bout : le dernier lien « ${dernier} » est atteint (dedans ${dernierDedans}) et le chevron suivant se retire (${!mEnd.chevronSuivant.visible})`,
    );

    check(s.consoleErrors.length === 0, `G 1024 : aucune erreur console ${s.consoleErrors.join(" | ")}`);
  } finally {
    await s.close();
  }
}

// ---------------------------------------------------------------------------
// 1600 x 900 : tout tient, aucun chevron (l'autre etat, symetrique de F)
// ---------------------------------------------------------------------------
{
  const s = await ouvrir({ taille: { width: 1600, height: 900 } });
  try {
    const m = await s.page.evaluate(RELEVE);
    const dehors = m.liens.filter((l) => !l.dedans).map((l) => l.id);
    check(
      m.deborde === false && dehors.length === 0,
      `H 1600 x 900 : les huit liens tiennent sans deborder (deborde ${m.deborde} ; hors-champ : ${dehors.join(" ") || "aucun"})`,
    );
    check(
      !m.chevronSuivant.visible && !m.chevronPrecedent.visible,
      `H 1600 x 900 : aucun chevron quand tout tient (suivant ${m.chevronSuivant.visible}, precedent ${m.chevronPrecedent.visible})`,
    );
    check(m.liens.filter((l) => l.coupe).length === 0, `H 1600 x 900 : aucun lien comprime`);
    check(m.debordPage <= 0, `H 1600 x 900 : la page ne deborde pas (${m.debordPage} px)`);
    await s.page.mouse.move(1, 1);
    await s.page.screenshot({ path: path.join(OUT, "reglette-clair-1600x900.png") });
    check(s.consoleErrors.length === 0, `G 1600 : aucune erreur console ${s.consoleErrors.join(" | ")}`);
  } finally {
    await s.close();
  }
}

// ---------------------------------------------------------------------------
// 1536 x 793 : releve sans seuil, la fenetre de Matteo
// ---------------------------------------------------------------------------
{
  const s = await ouvrir({ taille: { width: 1536, height: 793 } });
  try {
    const m = await s.page.evaluate(RELEVE);
    check(
      !!m.reglette && !!m.flotte && m.flotteDefile !== null,
      `RELEVE SANS SEUIL 1536 x 793 : ciel ${Math.round(m.ciel?.haut ?? 0)} px, reglette ${m.reglette?.haut} px, flotte ${Math.round(m.flotte?.haut ?? 0)} px, cinq agents, la flotte defile : ${m.flotteDefile} (repere maquette : 351 / 40 / 330, sans defilement)`,
    );
    await s.page.screenshot({ path: path.join(OUT, "reglette-clair-1536x793.png") });
  } finally {
    await s.close();
  }
}

srv.stop();
await pont.arreter();
fs.rmSync(WS, { recursive: true, force: true });
done();
