// VECTEUR DE LA VITRINE DES PROJETS.
//
// L'ecran d'accueil des projets n'existait pas : l'onglet Projets n'avait pas
// d'etat par defaut, seulement un tableau de bord ouvert sur un projet.
//
// CE QU'IL JUGE, ET C'EST INHABITUEL : autant ce que la page MONTRE que ce
// qu'elle NE MONTRE PAS. Jarvis avait propose des cartes portant les ordres en
// cours, les blocages et la derniere livraison ; Matteo a refuse, parce
// qu'entre le planning et l'accueil il y a deja enormement d'information et que
// cette page doit servir a retrouver un projet et a RESPIRER.
//
// Une decision "on n'affiche pas X" ne se garde pas toute seule : elle
// s'erode, un ajout a la fois, chacun raisonnable. C'est le seul genre de
// decision qu'un vecteur peut tenir a la place d'un humain, et c'est pour ca
// que les assertions negatives sont ici les plus importantes.
//
// ZERO QUOTA : dev-bridge sur espace jetable + doublure.
//
// LA PORTE DE RETOUR EST UNIQUE (15/09, retrait de la colonne laterale). La
// fiche porte « Revenir à tous les projets » sur sa plaque, la vitrine n'en
// porte aucun. Garantie d'unicite, tenue par R1 (vitrine) et R2 (fiche) ; R2 est
// aussi le temoin de R1 - un selecteur qui compte 1 sur la fiche n'est pas
// aveugle quand il rend 0 sur la vitrine.
//
// FALSIFICATION :
//   ROSTER_SABOTAGE=projets-retour-double node verify/accueil-projets.verif.mjs
//     -> R1 et R2 ROUGISSENT

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
} from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");

// LE LEVIER D'INTERFACE NE DOIT PAS ATTEINDRE LE MOTEUR. `demarrerPontDeTest`
// recopie `process.env` dans l'environnement du pont, et `dev-bridge.mjs` refuse
// au demarrage un nom de sabotage qu'il ne connait pas (mesure du 13/09 sur
// tiroir-fichiers : pont jamais demarre, zero assertion rendue). On le lit, puis
// on le retire AVANT de demarrer le pont : il n'atteint la page que par
// `localStorage`.
const UI_SABOTAGE = process.env.ROSTER_SABOTAGE ?? "";
delete process.env.ROSTER_SABOTAGE;
if (UI_SABOTAGE) console.log(`[SABOTAGE UI] roster:ui-sabotage=${UI_SABOTAGE}`);

// Captures d'un run sabote : HORS depot, jamais a la place des nominales - une
// capture ne dit pas d'elle-meme dans quel mode elle a ete prise.
const OUT = UI_SABOTAGE
  ? fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-vitrine-captures-sabotage-"))
  : "verify/captures";
fs.mkdirSync(OUT, { recursive: true });

const WS = path.join(os.tmpdir(), "berlioz-vitrine");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

// Pont de test ISOLE sur un port libre, jamais 8790 (BACKLOG 6.17).
const pont = await demarrerPontDeTest({ workspace: WS, env: { ROSTER_CHILD_PATH: ENFANT } });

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

// ---------------------------------------------------------------------------
// LE DECOR
//
// Trois projets : un AVEC description, un SANS, et un troisieme pour que la
// grille en soit une. Le projet sans description est le cas qui compte : la
// carte ne doit rien mettre a la place, et surtout pas une phrase de
// remplissage.
//
// On ajoute AUSSI un projet porteur d'ordres, de blocages et de chantiers.
// Sans lui, "la carte ne montre pas d'ordre en cours" serait vrai parce qu'il
// n'y en a aucun a montrer - une assertion negative sur un decor vide ne
// prouve rien, c'est la forme degeneree habituelle.
// ---------------------------------------------------------------------------
await rpc("agent.create", {
  slug: "vigie",
  name: "Vigie",
  description: "decor",
  allowed_tools: ["Read"],
  claude_md: "# Vigie\n",
});
await rpc("project.create", {
  slug: "cartographie",
  name: "Cartographie",
  description: "Outil interne de rendu de cartes vectorielles.",
});
await rpc("project.create", { slug: "sans-description", name: "Sans description" });
await rpc("project.create", {
  slug: "charge",
  name: "Chargé",
  description: "Projet porteur d'ordres et de chantiers, pour eprouver ce que la vitrine tait.",
});
await rpc("project.chantier", { slug: "charge", title: "CHANTIER-QUI-NE-DOIT-PAS-PARAITRE" });
await rpc("project.decision", {
  slug: "charge",
  title: "DECISION-QUI-NE-DOIT-PAS-PARAITRE",
  rationale: "decor",
});

const srv = await startPreview({
  command: pont.viteCommand(),
});
const s = await launchPage({
  device: "desktop",
  reducedMotion: "reduce",
  initStorage: UI_SABOTAGE ? { "roster:ui-sabotage": UI_SABOTAGE } : undefined,
});
const erreursConsole = [];
s.page.on("console", (m) => m.type() === "error" && erreursConsole.push(m.text()));
s.page.on("pageerror", (e) => erreursConsole.push(String(e)));

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(
    s.page,
    srv.baseUrl,
    () => document.querySelector('[data-surface="barre-haute"]') !== null,
  );

  // -------------------------------------------------------------------
  // GARDE ANTI-TAUTOLOGIE, sur le DECOR
  //
  // Elle porte sur ce que le decor controle : les trois projets existent, l'un
  // sans description, et le projet "charge" porte VRAIMENT un chantier et une
  // decision. Sans cette derniere partie, les assertions negatives plus bas
  // seraient vraies faute de matiere.
  // -------------------------------------------------------------------
  const projets = await rpc("project.list", undefined);
  const digest = await rpc("project.digest", { slug: "charge" });
  check(
    projets.length === 3 && projets.some((p) => !p.description),
    `decor valide : ${projets.length} projets, dont un SANS description`,
  );
  check(
    (digest?.chantiers ?? []).length >= 1,
    `decor valide : le projet "charge" porte reellement ${(digest?.chantiers ?? []).length} chantier(s) - sans quoi "la carte ne le montre pas" serait vrai faute de matiere`,
  );
  if (projets.length !== 3 || !(digest?.chantiers ?? []).length) {
    throw new Error("decor insuffisant : NON MESURE");
  }

  // -------------------------------------------------------------------
  // 1. L'ONGLET PROJETS A UN ETAT PAR DEFAUT, ET C'EST LA VITRINE
  // -------------------------------------------------------------------
  await s.page.click(`[data-surface="barre-haute"] button:text-is('Projets')`);
  await s.page
    .waitForFunction(
      () => document.querySelector('[data-surface="accueil-projets"]') !== null,
      null,
      { timeout: 15_000 },
    )
    .catch(() => {});
  const vitrine = await s.page.evaluate(
    () => document.querySelector('[data-surface="accueil-projets"]') !== null,
  );
  check(
    vitrine,
    vitrine
      ? "l'onglet Projets ouvre la VITRINE, pas un projet choisi d'office"
      : "l'onglet Projets n'a toujours pas d'etat par defaut",
  );

  // -------------------------------------------------------------------
  // 2. UNE CARTE PAR PROJET, AVEC UNE ILLUSTRATION
  // -------------------------------------------------------------------
  const cartes = await s.page.evaluate(() =>
    [...document.querySelectorAll('[data-surface="accueil-projets"] [data-projet]')].map((c) => ({
      slug: c.getAttribute("data-projet"),
      texte: c.innerText,
      // Illustration = un SVG genere ou une image de logo. On mesure sa
      // PRESENCE et sa HAUTEUR : un SVG present mais a zero pixel serait une
      // carte vide qui passe l'assertion.
      illustration: Boolean(c.querySelector("svg, img")),
      hauteurIllustration: c.querySelector("svg, img")?.getBoundingClientRect().height ?? 0,
    })),
  );
  check(cartes.length === 3, `une carte par projet (${cartes.length} pour 3 projets)`);
  check(
    cartes.every((c) => c.illustration && c.hauteurIllustration > 40),
    `chaque carte porte une illustration VISIBLE (hauteurs : ${cartes.map((c) => Math.round(c.hauteurIllustration)).join(", ")})`,
  );

  // Deterministe : deux projets differents n'ont pas la meme image, et la
  // meme graine rend toujours la meme. Sans ca, l'illustration ne sert pas a
  // reconnaitre.
  const signatures = await s.page.evaluate(() =>
    [...document.querySelectorAll('[data-surface="accueil-projets"] [data-projet] svg')].map(
      (e) => e.innerHTML.length + ":" + e.innerHTML.slice(0, 60),
    ),
  );
  check(
    new Set(signatures).size === signatures.length,
    `les illustrations DIFFERENT d'un projet a l'autre (${new Set(signatures).size} distinctes sur ${signatures.length})`,
  );

  // -------------------------------------------------------------------
  // 3. LA DESCRIPTION EST LA QUAND ELLE EXISTE, ET RIEN QUAND ELLE MANQUE
  // -------------------------------------------------------------------
  const carto = cartes.find((c) => c.slug === "cartographie");
  const sansDesc = cartes.find((c) => c.slug === "sans-description");
  check(
    /rendu de cartes vectorielles/i.test(carto?.texte ?? ""),
    "la description ecrite par l'agent est affichee",
  );
  check(
    (sansDesc?.texte ?? "").replace(/sans description/i, "").trim().length === 0,
    `une carte SANS description ne met rien a la place (lu : "${(sansDesc?.texte ?? "").replace(/\n/g, " ")}") - une phrase de remplissage occuperait la place en ne disant rien`,
  );

  // -------------------------------------------------------------------
  // 4. CE QUE LA VITRINE NE MONTRE PAS - decision fermee de Matteo
  //
  // Les assertions les plus importantes du fichier. Elles tiennent une
  // decision de conception qui, sans elles, s'eroderait un ajout a la fois.
  // -------------------------------------------------------------------
  const texteVitrine = await s.page.evaluate(
    () => document.querySelector('[data-surface="accueil-projets"]')?.innerText ?? "",
  );
  check(
    !/CHANTIER-QUI-NE-DOIT-PAS-PARAITRE/i.test(texteVitrine),
    "la vitrine ne montre AUCUN chantier - le detail appartient a l'interieur du projet",
  );
  check(
    !/DECISION-QUI-NE-DOIT-PAS-PARAITRE/i.test(texteVitrine),
    "la vitrine ne montre AUCUNE decision",
  );
  // CETTE ASSERTION EST STRUCTURELLE, PAS LEXICALE, et la premiere version ne
  // l'etait pas : elle cherchait les mots "ordre", "bloque", "livre" dans la
  // page. Elle a rougi sur la description de mon propre decor, qui contenait
  // le mot "ordres". L'instrument accusait le produit d'une faute du decor.
  //
  // Un test par mots-clefs sur une decision de conception est de toute facon
  // faible : il passerait devant un compteur "3 en cours" qui n'emploie aucun
  // des mots surveilles. On verifie donc la COMPOSITION : chaque carte ne
  // contient QUE le nom du projet et sa description, rien d'autre.
  const surplus = await s.page.evaluate(() =>
    [...document.querySelectorAll('[data-surface="accueil-projets"] [data-projet]')].map((c) => {
      const nom = c.querySelector("span")?.innerText ?? "";
      const desc = c.querySelectorAll("span")[1]?.innerText ?? "";
      const reste = c.innerText.replace(nom, "").replace(desc, "").trim();
      return { slug: c.getAttribute("data-projet"), reste };
    }),
  );
  const bavardes = surplus.filter((c) => c.reste.length > 0);
  check(
    bavardes.length === 0,
    bavardes.length === 0
      ? "une carte ne contient QUE le nom et la description - aucune information de suivi ne s'y est glissee"
      : `une carte porte autre chose que le nom et la description : ${bavardes
          .map((c) => `${c.slug} -> "${c.reste.replace(/\n/g, " ").slice(0, 60)}"`)
          .join(" ; ")}`,
  );

  // -------------------------------------------------------------------
  // 4bis. L'ILLUSTRATION EST EN COULEUR, ET LA COULEUR RESTE DANS LA CHARTE
  //
  // Demande de Matteo du 31/07. Les deux moities comptent autant : une
  // illustration grise ne repond pas a la demande, et une illustration qui
  // tire un orange vif prendrait l'oeil comme une alerte sur une page qui
  // n'appelle aucun geste. Le vermillon marque ce sur quoi on agit ; il ne
  // doit apparaitre nulle part ici.
  // -------------------------------------------------------------------
  const teintes = await s.page.evaluate(() => {
    const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const remplissages = [
      ...document.querySelectorAll('[data-surface="accueil-projets"] [data-projet] svg *[fill]'),
    ]
      .map((e) => e.getAttribute("fill"))
      .filter((f) => /^#[0-9a-f]{6}$/i.test(f ?? ""));
    const uniques = [...new Set(remplissages)];
    // Saturation approchee : ecart entre la composante la plus forte et la
    // plus faible. Un gris a un ecart nul.
    const ecart = (h) => {
      const [r, g, b] = hex(h);
      return Math.max(r, g, b) - Math.min(r, g, b);
    };
    // Distance au vermillon de la charte, mesuree sur le jeton REEL et non sur
    // une valeur recopiee ici : un vecteur qui porte sa propre copie de la
    // palette derive a la premiere repalettisation.
    const sonde = document.createElement("span");
    sonde.className = "bg-rk-accent";
    document.body.appendChild(sonde);
    const acc = getComputedStyle(sonde).backgroundColor.match(/\d+/g).map(Number);
    sonde.remove();
    const distance = (h) => {
      const [r, g, b] = hex(h);
      return Math.hypot(r - acc[0], g - acc[1], b - acc[2]);
    };
    return {
      uniques,
      colorees: uniques.filter((h) => ecart(h) >= 12).length,
      procheVermillon: uniques.filter((h) => distance(h) < 70),
    };
  });
  check(
    teintes.colorees > 0,
    `les illustrations sont EN COULEUR (${teintes.colorees} teinte(s) non grise sur ${teintes.uniques.length}) - une grille grise ne repond pas a la demande`,
  );
  check(
    teintes.procheVermillon.length === 0,
    teintes.procheVermillon.length === 0
      ? "et aucune ne s'approche du vermillon, qui reste reserve a ce qui appelle un geste"
      : `une illustration tire une teinte proche du vermillon (${teintes.procheVermillon.join(", ")}) : sur une page qui n'appelle aucun geste, elle se lirait comme une alerte`,
  );

  await settle(s.page, { extraMs: 400 });
  await s.page.screenshot({ path: path.join(OUT, "accueil-projets-vitrine.png") });

  // -------------------------------------------------------------------
  // 4ter. L'OMBRE AU SURVOL, DANS LES DEUX MODES
  //
  // Recette de Matteo du 15/09 (ordre 2026-09-15-1108). En sombre, l'ombre de
  // la carte etait NOIRE sur un fond presque noir, donc invisible - sonde du
  // 15/09 : `rgb(0, 0, 0) 6px 6px 0` sur `rgb(12, 11, 10)`. Elle est
  // desormais l'encre du mode, en miroir du clair. Ce qui est juge est l'ombre
  // CALCULEE de la vraie carte, au repos et au survol, comparee a l'encre LUE
  // dans la page - jamais une valeur recopiee ici, qui deriverait a la premiere
  // repalettisation.
  //
  // O1 EST LE TEMOIN : le clair rendait deja rien au repos et l'encre au
  // survol. Si O1 rougit, c'est l'instrument ou le clair qui a bouge, et O2 ne
  // se lit pas.
  //
  // FALSIFICATION par rejeu sur le CSS de main (un levier ne peut pas vivre
  // dans une feuille de style) :
  //   git show 3a51027:src/index.css > src/index.css
  //   node verify/accueil-projets.verif.mjs   -> O2 ROUGIT (ombre noire), O1 reste vert
  //   git show HEAD:src/index.css > src/index.css
  // -------------------------------------------------------------------
  {
    const INTERRUPTEUR = '[data-surface="barre-haute"] button[data-action="basculer-theme"]';
    const CARTE = '[data-surface="accueil-projets"] [data-projet="cartographie"]';
    const lireOmbre = async () => {
      await s.page.mouse.move(2, 2);
      await settle(s.page, { extraMs: 150 });
      const repos = await s.page.$eval(CARTE, (c) => getComputedStyle(c).boxShadow);
      await s.page.hover(CARTE);
      await settle(s.page, { extraMs: 150 });
      const mesure = await s.page.$eval(CARTE, (c) => {
        const sonde = document.createElement("span");
        sonde.style.color = "var(--v7-encre)";
        document.body.appendChild(sonde);
        const encre = getComputedStyle(sonde).color;
        sonde.remove();
        return {
          sombre: document.documentElement.classList.contains("dark"),
          survol: getComputedStyle(c).boxShadow,
          encre,
          fond: getComputedStyle(document.body).backgroundColor,
        };
      });
      await s.page.mouse.move(2, 2);
      return { repos, ...mesure };
    };

    const clair = await lireOmbre();
    check(
      !clair.sombre && clair.repos === "none" && clair.survol === `${clair.encre} 6px 6px 0px 0px`,
      `O1 (temoin): en CLAIR, rien au repos et l'encre du mode au survol (repos=${clair.repos}, survol=${clair.survol}, encre=${clair.encre})`,
    );

    await s.page.click(INTERRUPTEUR);
    await s.page
      .waitForFunction(() => document.documentElement.classList.contains("dark"), null, { timeout: 5_000 })
      .catch(() => {});
    const sombre = await lireOmbre();
    check(
      sombre.sombre &&
        sombre.repos === "none" &&
        sombre.survol === `${sombre.encre} 6px 6px 0px 0px` &&
        sombre.encre !== sombre.fond,
      `O2: en SOMBRE, rien au repos et l'encre du mode au survol, distincte du fond (sombre=${sombre.sombre}, repos=${sombre.repos}, survol=${sombre.survol}, encre=${sombre.encre}, fond=${sombre.fond})`,
    );

    // Retour au clair : la suite du vecteur a ete ecrite et mesuree en clair.
    await s.page.click(INTERRUPTEUR);
    await s.page
      .waitForFunction(() => !document.documentElement.classList.contains("dark"), null, { timeout: 5_000 })
      .catch(() => {});
  }

  // -------------------------------------------------------------------
  // 5. LA CARTE OUVRE LE PROJET, ET ON PEUT REVENIR
  //
  // Une page d'accueil sans porte de retour n'est atteignable qu'au
  // demarrage, c'est-a-dire presque jamais.
  // -------------------------------------------------------------------
  // R1 : LA VITRINE NE PORTE AUCUN RETOUR. Jusqu'au 15/09 elle en portait un,
  // dans la colonne laterale, et il ramenait la ou l'on etait deja.
  const retoursVitrine = await s.page
    .locator('button[aria-label="Revenir à tous les projets"]')
    .count();
  check(
    retoursVitrine === 0,
    `R1: la vitrine ne porte aucun bouton de retour (${retoursVitrine} trouve(s))`,
  );

  await s.page.click('[data-surface="accueil-projets"] [data-projet="cartographie"]');
  await s.page
    .waitForFunction(
      () => document.querySelector('[data-surface="accueil-projets"]') === null,
      null,
      { timeout: 10_000 },
    )
    .catch(() => {});
  const surTableau = await s.page.evaluate(
    () => document.querySelector('[data-surface="accueil-projets"]') === null,
  );
  check(surTableau, "cliquer une carte ouvre le tableau de bord du projet");

  // R2 : LA FICHE EN PORTE UN, ET C'EST LA PLAQUE. On compte le libelle ET on
  // exige que son porteur soit `fiche-retour` : un compte a 1 porte par un autre
  // bouton passerait sinon.
  await s.page
    .waitForFunction(() => document.querySelector("[data-testid='fiche-retour']") !== null, null, {
      timeout: 10_000,
    })
    .catch(() => {});
  const retoursFiche = await s.page.evaluate(() =>
    [...document.querySelectorAll('button[aria-label="Revenir à tous les projets"]')].map((b) =>
      b.getAttribute("data-testid"),
    ),
  );
  check(
    retoursFiche.length === 1 && retoursFiche[0] === "fiche-retour",
    `R2: la fiche porte UN bouton de retour, celui de la plaque (${JSON.stringify(retoursFiche)})`,
  );

  // La porte est designee par son identifiant, pas par un libelle qu'on espere
  // unique : R2 vient d'etablir que les deux coincident.
  await s.page.click("[data-testid='fiche-retour']");
  await s.page
    .waitForFunction(
      () => document.querySelector('[data-surface="accueil-projets"]') !== null,
      null,
      { timeout: 10_000 },
    )
    .catch(() => {});
  const revenu = await s.page.evaluate(
    () => document.querySelector('[data-surface="accueil-projets"]') !== null,
  );
  check(revenu, "on peut REVENIR a la vitrine depuis un projet ouvert");

  // -------------------------------------------------------------------
  // 6. LES CHAMPS DE SAISIE DE CHEMIN ONT DISPARU
  // -------------------------------------------------------------------
  await s.page.click('[data-surface="accueil-projets"] button:has-text("Importer ou créer")');
  await s.page
    .waitForFunction(() => document.querySelector('[data-surface="intendance"]') !== null, null, {
      timeout: 10_000,
    })
    .catch(() => {});
  const champsChemin = await s.page.evaluate(() =>
    [...document.querySelectorAll('[data-surface="intendance"] input')]
      .map((e) => e.getAttribute("aria-label") ?? e.getAttribute("placeholder") ?? "")
      .filter((l) => /chemin|dépôt|depot/i.test(l)),
  );
  check(
    champsChemin.length === 0,
    `aucun champ de saisie de CHEMIN dans le geste de projet (${champsChemin.join(", ") || "aucun"}) - ils existaient parce que le moteur avait besoin qu'on lui dise ou regarder`,
  );

  check(erreursConsole.length === 0, `0 erreur console (${erreursConsole.length} relevee(s))`);
  if (erreursConsole.length) console.error(erreursConsole);
} finally {
  await s.close();
  await srv.stop?.();
  pont.arreter();
}

done();
