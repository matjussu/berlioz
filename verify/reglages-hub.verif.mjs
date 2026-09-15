// VECTEUR DU HUB DES REGLAGES - refonte V7, lot 6a (15/09).
//
//   node verify/reglages-hub.verif.mjs
//   ROSTER_SABOTAGE=reglages-porte-muette node verify/reglages-hub.verif.mjs
//
// CE QU'IL JUGE (ordre 2026-09-15-1723, cadrage accepte par Jarvis le 15/09 a 17h32).
//  A. LES PORTES. Sept tuiles, dans l'ordre de lecture, et chacune fait son effet :
//     la surface est ABSENTE avant le clic, PRESENTE apres, ABSENTE apres sa
//     fermeture, le hub toujours la. Le « absente avant » n'est pas une politesse :
//     l'intendance a deux portes (le hub et la vitrine des projets), et une surface
//     restee ouverte ferait passer une tuile muette pour une tuile qui marche.
//     La Regie n'ouvre rien, elle BASCULE le theme : la classe `dark` change, et
//     l'interrupteur de la barre haute le dit aussi (un seul mecanisme).
//     Aucune tuile « regles » : surface retiree le 04/09 (D7).
//     Mesure du 15/09 avant ce lot : la porte « poste » (Actions machine) n'etait
//     parcourue par AUCUN vecteur (poste-journal.verif passe par une page isolee).
//  B. LE CLAVIER : Tab parcourt les sept tuiles dans l'ordre de lecture, et la
//     tuile qui a le focus porte un contour visible.
//  C. LE DAMIER, en clair puis en sombre, juge sur les boites RENDUES : chaque
//     paire de tuiles voisines est separee par le filet ; dans la grille 3 x 2,
//     deux voisines n'ont jamais la meme teinte ; chaque teinte peint un seul fond,
//     et les deux fonds different ; les quatre sujets de la maquette gardent sa
//     teinte ; en sombre, aucune tuile n'est un pave clair (design system 2.3).
//  D. LA LECTURE : le nom et la ligne de chaque tuile a 4,5:1 au moins contre le
//     fond de SA tuile, en clair et en sombre.
//  E. LA FENETRE MINIMALE 1024 x 700 : les sept tuiles tiennent sans defilement,
//     aucun texte ne sort de sa tuile, rien ne deborde en largeur.
//  F. 0 erreur console.
//  Il ne juge pas le pixel (D8, lot 7). Captures pour lecture : verify/captures/reglages/.
//
// FALSIFICATION (levier de src/lib/uiSabotage.ts) :
//   ROSTER_SABOTAGE=reglages-porte-muette -> A « porte intendance » ROUGIT, et elle seule.
//
// ZERO QUOTA : pont de test isole, doublure d'enfant, un agent cree par le verbe du
// produit (la barre haute ne se rend qu'avec au moins un agent).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
} from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ongletHaut, fermer } from "./portes.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();

// LES LEVIERS DE CE VECTEUR N'EXISTENT QUE DANS LA PAGE. Meme garde que
// graphe.verif.mjs : la variable est retiree de l'environnement avant de charger le
// moteur (sabotage.mjs leve sur un nom qu'il ne connait pas), et un nom connu NI du
// moteur NI de la page arrete le run - un levier qui ne s'active pas produirait un
// faux vert. Temoin de lecture du catalogue : il doit contenir le levier de ce vecteur.
const SABOTAGE = process.env.ROSTER_SABOTAGE ?? "";
delete process.env.ROSTER_SABOTAGE;
const { SABOTAGES } = await import("../sidecar/src/sabotage.mjs");
const CATALOGUE_UI = [
  ...fs
    .readFileSync(path.join(RACINE, "src/lib/uiSabotage.ts"), "utf8")
    .matchAll(/^ {2}"([a-z0-9-]+)":/gm),
].map((m) => m[1]);
if (!CATALOGUE_UI.includes("reglages-porte-muette")) {
  throw new Error(`catalogue des leviers de la page illisible (${CATALOGUE_UI.length} nom(s) lus) : run interrompu`);
}
const NOMS = SABOTAGE.split(",").map((x) => x.trim()).filter(Boolean);
const INCONNUS = NOMS.filter((x) => !Object.hasOwn(SABOTAGES, x) && !CATALOGUE_UI.includes(x));
if (INCONNUS.length) {
  throw new Error(
    `ROSTER_SABOTAGE : levier(s) inconnu(s) du moteur ET de la page : ${INCONNUS.join(", ")}. ` +
      `Run interrompu : un levier qui ne s'active pas produirait un faux vert.`
  );
}
const SABOTAGE_PONT = NOMS.filter((x) => Object.hasOwn(SABOTAGES, x)).join(",");
if (SABOTAGE) console.log(`[SABOTAGE] page=${SABOTAGE} pont=${SABOTAGE_PONT || "(aucun)"}`);

const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-reglages-hub-"));
const OUT = "verify/captures/reglages";
fs.mkdirSync(OUT, { recursive: true });

// Pont de test ISOLE sur un port libre, jamais 8790. Grace du watchdog elargie comme
// graphe.verif : le premier chromium a froid peut depasser la grace par defaut.
const pont = await demarrerPontDeTest({
  workspace: WS,
  sabotage: SABOTAGE_PONT || null,
  env: { ROSTER_CHILD_PATH: ENFANT, ROSTER_WATCHDOG_GRACE_MS: "60000" },
});
await pont.rpc("agent.create", {
  slug: "vigie",
  name: "Vigie",
  description: "decor du vecteur du hub des reglages",
  allowed_tools: ["Read"],
  claude_md: "# Vigie\n",
});
const srv = await startPreview({ command: pont.viteCommand() });

/** L'ordre de lecture attendu, et la surface que chaque porte doit ouvrir. */
const PORTES = [
  { id: "agent", surface: "creation-agent" },
  { id: "canaux", surface: "canaux" },
  { id: "intendance", surface: "intendance" },
  { id: "rituels", surface: "rituels" },
  { id: "mobile", surface: "vue-mobile" },
  { id: "poste", surface: "poste-journal" },
  { id: "regie", surface: null },
];
const ORDRE = PORTES.map((p) => p.id);
/** Teinte de la maquette pour ses quatre sujets (berlioz-reglages.html l.79-119). */
const TEINTE_MAQUETTE = { agent: "papier", canaux: "encre", rituels: "encre", mobile: "papier" };
const TUILE = (id) => `[data-surface="reglages"] button[data-porte="${id}"]`;
const INTERRUPTEUR = '[data-surface="barre-haute"] button[data-action="basculer-theme"]';

/**
 * Releve des tuiles telles qu'elles sont RENDUES : boites, fonds, contrastes.
 * Les couleurs passent par un canevas : le navigateur rend `getComputedStyle` en
 * rgb(), oklab() ou color() selon la declaration, et le canevas les ramene toutes
 * en sRGB - un parseur maison n'en lirait qu'une partie.
 */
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
  const ratio = (a, b) => {
    const x = lum(a);
    const y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const sur = (fg, bg) => [0, 1, 2].map((i) => fg[3] * fg[i] + (1 - fg[3]) * bg[i]);
  return [...document.querySelectorAll('[data-surface="reglages"] button[data-porte]')].map((el) => {
    const r = el.getBoundingClientRect();
    const fond = rgba(getComputedStyle(el).backgroundColor);
    const texte = (e) => {
      if (!e) return null;
      const b = e.getBoundingClientRect();
      return {
        ratio: Math.round(ratio(sur(rgba(getComputedStyle(e).color), fond), fond) * 100) / 100,
        haut: b.top,
        dedans:
          b.width > 0 &&
          b.left >= r.left - 0.5 &&
          b.right <= r.right + 0.5 &&
          b.top >= r.top - 0.5 &&
          b.bottom <= r.bottom + 0.5 &&
          e.scrollWidth <= e.clientWidth + 1,
      };
    };
    return {
      id: el.dataset.porte,
      teinte: el.dataset.teinte ?? null,
      x: r.left,
      y: r.top,
      w: r.width,
      h: r.height,
      fond: fond.slice(0, 3).join(","),
      opaque: fond[3] === 1,
      lum: Math.round(lum(fond) * 1000) / 1000,
      nom: texte(el.querySelector(".rk-tuile-nom")),
      quoi: texte(el.querySelector(".rk-tuile-quoi")),
    };
  });
};

/**
 * Les paires de tuiles qui partagent un bord, avec l'ecart qui les separe, et les
 * paires qui se RECOUVRENT.
 *
 * LE RECOUVREMENT EST UN DEFAUT, PAS UNE PAIRE A ECARTER. Le premier jet (15/09)
 * ne gardait que les ecarts entre -1 et 4 px : deux tuiles superposees sortaient
 * du releve en silence, et « un filet separe chaque paire » restait vert sur un
 * hub dont les sept tuiles s'empilaient dans des colonnes de 12 px (collision de
 * `.rk-damier` avec la grille du detail de contexte). Seul le temoin du nombre de
 * voisinages a rougi. Le recouvrement a donc son propre verdict.
 */
function voisines(tuiles) {
  const paires = [];
  const recouvrements = [];
  for (let i = 0; i < tuiles.length; i++) {
    for (let j = i + 1; j < tuiles.length; j++) {
      const a = tuiles[i];
      const b = tuiles[j];
      const recouvreY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      const recouvreX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      if (recouvreX > 1 && recouvreY > 1) {
        recouvrements.push(`${a.id}|${b.id}`);
        continue;
      }
      const ecartX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
      const ecartY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
      if (recouvreY > 10 && ecartX > -1 && ecartX < 4) paires.push({ a, b, ecart: ecartX });
      else if (recouvreX > 10 && ecartY > -1 && ecartY < 4) paires.push({ a, b, ecart: ecartY });
    }
  }
  return { paires, recouvrements };
}

/** C et D pour un mode : le damier et la lecture. */
function jugerDamier(tuiles, mode) {
  const { paires, recouvrements } = voisines(tuiles);
  check(
    recouvrements.length === 0,
    `${mode} : aucune tuile n'en recouvre une autre (${recouvrements.join(" ") || "aucune"} ; boites ${tuiles.map((t) => `${t.id}:${Math.round(t.x)},${Math.round(t.y)},${Math.round(t.w)}x${Math.round(t.h)}`).join(" ")})`
  );
  const touchees = new Set(paires.flatMap((p) => [p.a.id, p.b.id]));
  // Une preuve sur zero paire doit echouer : chaque tuile a au moins une voisine.
  check(
    paires.length >= 7 && touchees.size === tuiles.length,
    `${mode} : le releve voit les voisinages (${paires.length} paires, ${touchees.size}/${tuiles.length} tuiles)`
  );
  const collees = paires.filter((p) => p.ecart < 0.9).map((p) => `${p.a.id}|${p.b.id}:${p.ecart.toFixed(2)}`);
  check(collees.length === 0, `${mode} : un filet separe chaque paire de tuiles voisines (collees : ${collees.join(" ") || "aucune"})`);

  const hMin = Math.min(...tuiles.map((t) => t.h));
  const grandes = tuiles.filter((t) => t.h > 1.5 * hMin).map((t) => t.id);
  const memeTeinte = paires
    .filter((p) => !grandes.includes(p.a.id) && !grandes.includes(p.b.id) && p.a.teinte === p.b.teinte)
    .map((p) => `${p.a.id}|${p.b.id}`);
  check(
    grandes.length === 1 && grandes[0] === "agent" && memeTeinte.length === 0,
    `${mode} : la creation d'agent seule est grande, et dans la grille 3 x 2 deux voisines n'ont jamais la meme teinte (grandes=${grandes.join(",")}, meme teinte : ${memeTeinte.join(" ") || "aucune"})`
  );

  // LES NOMS D'UNE MEME RANGEE SONT A LA MEME HAUTEUR. Vu sur la capture du run v2
  // (15/09), aucun verdict ne le disait : la ligne de l'Intendance tenait sur quatre
  // lignes et le centrage vertical remontait son nom de 8 px par rapport a ses
  // voisines. La grande tuile est hors rangee.
  const rangees = new Map();
  for (const t of tuiles.filter((x) => !grandes.includes(x.id))) {
    const cle = Math.round(t.y);
    rangees.set(cle, [...(rangees.get(cle) ?? []), t]);
  }
  const desalignees = [...rangees.values()]
    .map((r) => ({ ids: r.map((t) => t.id), ecart: Math.max(...r.map((t) => t.nom?.haut ?? 0)) - Math.min(...r.map((t) => t.nom?.haut ?? 0)) }))
    .filter((r) => r.ecart > 1);
  check(
    rangees.size === 2 && desalignees.length === 0,
    `${mode} : les noms d'une meme rangee sont a la meme hauteur (${rangees.size} rangees ; ecarts : ${desalignees.map((r) => `${r.ids.join(",")}:${r.ecart.toFixed(1)}px`).join(" ") || "aucun"})`
  );

  const fondsDe = (teinte) => [...new Set(tuiles.filter((t) => t.teinte === teinte).map((t) => t.fond))];
  const fp = fondsDe("papier");
  const fe = fondsDe("encre");
  check(
    tuiles.every((t) => t.opaque) && fp.length === 1 && fe.length === 1 && fp[0] !== fe[0],
    `${mode} : chaque teinte peint un seul fond opaque, et les deux different (papier ${fp.join("/")}, encre ${fe.join("/")})`
  );
  const ecartsMaquette = Object.entries(TEINTE_MAQUETTE)
    .filter(([id, teinte]) => tuiles.find((t) => t.id === id)?.teinte !== teinte)
    .map(([id]) => id);
  check(ecartsMaquette.length === 0, `${mode} : les quatre sujets de la maquette gardent sa teinte (ecarts : ${ecartsMaquette.join(",") || "aucun"})`);

  if (mode === "sombre") {
    const claires = tuiles.filter((t) => t.lum >= 0.05).map((t) => `${t.id}:${t.lum}`);
    check(claires.length === 0, `sombre : aucune tuile n'est un pave clair, luminance < 0,05 (${claires.join(" ") || "aucune"} ; ${tuiles.map((t) => t.lum).join(" ")})`);
  } else {
    const encreSombre = tuiles.filter((t) => t.teinte === "encre").every((t) => t.lum < 0.05);
    const papierClair = tuiles.filter((t) => t.teinte === "papier").every((t) => t.lum > 0.6);
    check(encreSombre && papierClair, `clair : l'encre est sombre et le papier clair (${tuiles.map((t) => `${t.id}:${t.lum}`).join(" ")})`);
  }

  const illisibles = tuiles
    .flatMap((t) => [
      [t.id, "nom", t.nom],
      [t.id, "ligne", t.quoi],
    ])
    .filter(([, , m]) => !m || m.ratio < 4.5)
    .map(([id, quoi, m]) => `${id}.${quoi}:${m?.ratio ?? "absent"}`);
  check(
    illisibles.length === 0,
    `${mode} : nom et ligne de chaque tuile a 4,5:1 au moins sur son fond (sous le seuil : ${illisibles.join(" ") || "aucun"} ; plus faible ${Math.min(...tuiles.flatMap((t) => [t.nom?.ratio ?? 0, t.quoi?.ratio ?? 0]))})`
  );
}

const stockage = SABOTAGE ? { "roster:ui-sabotage": SABOTAGE } : null;
const s = await launchPage({ device: { width: 1440, height: 900 }, reducedMotion: "reduce", initStorage: stockage });
try {
  await s.page.emulateMedia({ colorScheme: "light" });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  // Le rideau couvre le demarrage puis se retire : on juge l'application, pas lui.
  await s.page.waitForFunction(() => !document.querySelector('[data-surface="rideau"]'), null, { timeout: 15_000 });
  await ongletHaut(s.page, "Réglages");
  await s.page.waitForFunction(() => document.querySelector('[data-surface="reglages"]') !== null, null, { timeout: 15_000 });
  await settle(s.page, { extraMs: 300 });

  // ---------------------------------------------------------------- A0 la liste
  const ids = await s.page.$$eval('[data-surface="reglages"] button[data-porte]', (els) => els.map((e) => e.dataset.porte));
  check(
    JSON.stringify(ids) === JSON.stringify(ORDRE),
    `sept tuiles dans l'ordre de lecture (${ids.join(",")})`
  );
  check(!ids.includes("regles"), `aucune tuile « regles » : surface retiree le 04/09 (${ids.includes("regles")})`);

  // ---------------------------------------------------------------- C, D en clair
  jugerDamier(await s.page.evaluate(RELEVE), "clair");
  await s.page.mouse.move(1, 1); // hors des tuiles : la capture montre le repos, pas un survol
  await s.page.waitForTimeout(80);
  await s.page.screenshot({ path: path.join(OUT, "hub-clair.png") });

  // ---------------------------------------------------------------- B le clavier
  // On part du document et on tabule jusqu'a la premiere tuile : un focus pose par
  // programme ne declenche pas :focus-visible, et ce n'est pas le geste d'un clavier.
  await s.page.evaluate(() => document.activeElement?.blur());
  const parcours = [];
  let contours = 0;
  for (let n = 0; n < 60 && parcours.length < ORDRE.length; n++) {
    await s.page.keyboard.press("Tab");
    const f = await s.page.evaluate(() => {
      const e = document.activeElement;
      if (!e?.matches?.('[data-surface="reglages"] button[data-porte]')) return null;
      const st = getComputedStyle(e);
      return { id: e.dataset.porte, contour: st.outlineStyle !== "none" && parseFloat(st.outlineWidth) >= 2 };
    });
    if (f) {
      parcours.push(f.id);
      if (f.contour) contours += 1;
    } else if (parcours.length) break;
  }
  check(JSON.stringify(parcours) === JSON.stringify(ORDRE), `Tab parcourt les sept tuiles dans l'ordre de lecture (${parcours.join(",")})`);
  check(contours === ORDRE.length, `chaque tuile qui a le focus clavier porte un contour visible (${contours}/${ORDRE.length})`);
  await s.page.evaluate(() => document.activeElement?.blur());

  // ---------------------------------------------------------------- A les portes
  // UNE PORTE QU'ON NE PEUT PAS CLIQUER REND SON VERDICT, ELLE N'ARRETE PAS LE RUN.
  // Premier jet (15/09) : une tuile recouverte par sa voisine a fait expirer le clic
  // au bout de 30 s, et le vecteur s'est arrete sur « VERDICT INCOMPLET » - les cinq
  // portes suivantes n'ont rien mesure. Chaque porte a donc son delai et son rouge.
  for (const p of PORTES.filter((x) => x.surface)) {
    const present = (x) => !!document.querySelector(`[data-surface="${x}"]`);
    const avant = await s.page.evaluate(present, p.surface);
    const clic = await s.page.click(TUILE(p.id), { timeout: 5_000 }).then(
      () => "ok",
      (e) => String(e.message).split("\n")[0]
    );
    const ouverte =
      clic === "ok" &&
      (await s.page.waitForFunction(present, p.surface, { timeout: 8_000 }).then(() => true, () => false));
    let refermee = false;
    if (ouverte) {
      if (p.id === "agent") await s.page.click("[data-surface='creation-agent'] button:has-text('Annuler')").catch(() => {});
      else await fermer(s.page, p.surface);
      refermee = await s.page
        .waitForFunction(
          (x) => !document.querySelector(`[data-surface="${x}"]`) && !!document.querySelector('[data-surface="reglages"]'),
          p.surface,
          { timeout: 8_000 }
        )
        .then(() => true, () => false);
    }
    check(
      !avant && ouverte && refermee,
      `porte ${p.id} : ${p.surface} absente avant le clic, ouverte par la tuile, refermee sur le hub (avant=${avant}, ouverte=${ouverte}, refermee=${refermee})`
    );
  }

  // ---------------------------------------------------------------- A la regie
  const sombre = () => s.page.evaluate(() => document.documentElement.classList.contains("dark"));
  const avantR = { sombre: await sombre(), barre: await s.page.getAttribute(INTERRUPTEUR, "data-mode") };
  await s.page.click(TUILE("regie"));
  await s.page.waitForTimeout(200);
  const apresR = {
    sombre: await sombre(),
    barre: await s.page.getAttribute(INTERRUPTEUR, "data-mode"),
    pressee: await s.page.getAttribute(TUILE("regie"), "aria-pressed"),
    ligne: (await s.page.textContent(`${TUILE("regie")} .rk-tuile-quoi`))?.trim() ?? null,
  };
  check(
    avantR.sombre === false && avantR.barre === "clair" && apresR.sombre === true && apresR.barre === "sombre" && apresR.pressee === "true" && /clair/i.test(apresR.ligne ?? ""),
    `porte regie : la tuile bascule le theme par le mecanisme de la barre haute, et annonce le mode vise (${JSON.stringify({ avantR, apresR })})`
  );

  // ---------------------------------------------------------------- C, D en sombre
  await settle(s.page, { extraMs: 200 });
  jugerDamier(await s.page.evaluate(RELEVE), "sombre");
  await s.page.mouse.move(1, 1); // hors des tuiles : la capture montre le repos, pas un survol
  await s.page.waitForTimeout(80);
  await s.page.screenshot({ path: path.join(OUT, "hub-sombre.png") });

  await s.page.click(TUILE("regie"));
  await s.page.waitForTimeout(200);
  check((await sombre()) === false, `porte regie : un second clic repasse en clair`);

  // ---------------------------------------------------------------- E 1024 x 700
  await s.page.setViewportSize({ width: 1024, height: 700 });
  await s.page.waitForTimeout(250);
  const petit = await s.page.evaluate(RELEVE);
  const fenetre = await s.page.evaluate(() => {
    const m = document.querySelector('[data-surface="reglages"]');
    return {
      w: innerWidth,
      h: innerHeight,
      defileY: m ? m.scrollHeight > m.clientHeight + 1 : null,
      largeurDoc: document.documentElement.scrollWidth,
    };
  });
  const dehors = petit.filter((t) => t.x < -0.5 || t.x + t.w > fenetre.w + 0.5 || t.y + t.h > fenetre.h + 0.5).map((t) => t.id);
  check(
    petit.length === ORDRE.length && dehors.length === 0 && fenetre.defileY === false && fenetre.largeurDoc <= fenetre.w,
    `1024 x 700 : les sept tuiles tiennent sans defilement (dehors : ${dehors.join(",") || "aucune"}, defile=${fenetre.defileY}, largeur ${fenetre.largeurDoc}/${fenetre.w})`
  );
  const debordent = petit.filter((t) => !t.nom?.dedans || !t.quoi?.dedans).map((t) => t.id);
  check(debordent.length === 0, `1024 x 700 : aucun texte ne sort de sa tuile (${debordent.join(",") || "aucun"})`);
  await s.page.mouse.move(1, 1); // hors des tuiles : la capture montre le repos, pas un survol
  await s.page.waitForTimeout(80);
  await s.page.screenshot({ path: path.join(OUT, "hub-1024.png") });

  // ---------------------------------------------------------------- F
  check(s.consoleErrors.length === 0, `0 erreur console (${s.consoleErrors.length}) ${s.consoleErrors.slice(0, 2).join(" | ")}`);
} finally {
  await s.close();
}

pont.arreter();
fs.rmSync(WS, { recursive: true, force: true });
done();
