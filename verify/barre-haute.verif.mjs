// VECTEUR DE LA BARRE HAUTE V7 - refonte V7, lot 0b.
//
// CE QU'IL JUGE, et pourquoi une garantie NEGATIVE a besoin d'un temoin.
//
// La promesse de cette barre est "elle ne deborde a aucune des trois largeurs
// de l'invariant de fenetre" (1024, 1440, 2560). Une promesse negative est la
// plus mal verifiee de toutes : `debord <= 0` est vrai quand la barre tient,
// mais AUSSI quand on interroge le mauvais element, quand la page n'a pas fini
// de peindre, et quand aucune barre n'existe. Un tel vert ne distingue pas
// "ca tient" de "je suis aveugle".
//
// D'ou le levier `barre-jauges-jamais-compactes` (src/lib/uiSabotage.ts) : il
// desactive la forme compacte des jauges, qui est ce qui PORTE la propriete.
// Le meme jeu d'assertions est joue deux fois, sans levier puis avec, et le
// vecteur EXIGE que le second rougisse. C'est le temoin positif du "rien
// trouve".
//
// LE PREMIER LEVIER A ETE JETE, ET C'EST UNE MESURE DU 2026-09-11. Le candidat
// evident etait de retirer `min-w-0` de la cellule du quota - le defaut mesure
// sur main le 10/09 (1507 px reclames pour 1024). Resultat sous ce levier :
// 0 px de debord aux trois largeurs, donc un vecteur vert des deux cotes. La
// cause est que la cellule porte maintenant `container-type: inline-size`, qui
// detache deja sa largeur de son contenu : `min-w-0` y est devenu une ceinture
// sans rien a retenir. Un levier inerte mesure sa propre presence, pas la
// propriete.
//
// CE QU'IL JUGE ENCORE : les PORTES. Les libelles francais des cinq onglets
// sont des selecteurs de verify/portes.mjs, `data-surface="barre-haute"` est la
// prise "l'application est montee", `data-action="basculer-theme"` celle de
// l'interrupteur. Une refonte de barre casse ces trois choses sans qu'aucun
// typecheck ne bronche.
//
// ET LA FORME COMPACTE : a 1024 les jauges doivent PERDRE leurs barres et
// passer au libelle court ("5 H", "SEM"), et le libelle long "Quota semaine"
// ne doit pas etre rendu du tout - c'est ce qui ferme le libelle COUPE mesure
// le 10/09. Un libelle raccourci se lit, un libelle tronque non.
//
// QUOTA DETERMINISTE. Le quota passe par le seam `BERLIOZ_USAGE_FIXTURE`
// (usage-oauth.mjs) : sans lui, ce vecteur mesurerait l'abonnement REEL de
// Matteo, donc un pourcentage different a chaque run et un etat "non mesure"
// des que le reseau tousse - on ne saurait plus si un rouge vient de la barre
// ou de l'endpoint. Inerte en production : la variable n'y existe pas.
//
// ZERO QUOTA CONSOMME : dev-bridge sur espace jetable + doublure d'enfant.
//
// Usage : node verify/barre-haute.verif.mjs
//         (le levier `barre-jauges-jamais-compactes` est joue en interne)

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
import { appMontee } from "./portes.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");

const WS = path.join(os.tmpdir(), "berlioz-barre-haute");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

// FIXTURE D'USAGE : la meme forme que la reponse reelle de l'endpoint OAuth
// (memes `kind`, meme `percent`, meme `resets_at`), pour que ce qui est peint
// ici soit peint par le meme chemin qu'en production. `session` alimente la
// jauge 5 h, `weekly_all` la jauge Semaine, `weekly_scoped` l'infobulle.
const FIXTURE = path.join(WS, "usage.json");
fs.writeFileSync(
  FIXTURE,
  JSON.stringify({
    limits: [
      { kind: "session", group: "session", percent: 68, severity: "normal", resets_at: "2026-09-11T20:10:00.000+00:00", scope: null, is_active: true },
      { kind: "weekly_all", group: "weekly", percent: 24, severity: "normal", resets_at: "2026-09-15T05:59:59.000+00:00", scope: null, is_active: false },
      { kind: "weekly_scoped", group: "weekly", percent: 41, severity: "normal", resets_at: "2026-09-15T05:59:59.000+00:00", scope: { model: { id: null, display_name: "Opus" }, surface: null }, is_active: false },
    ],
  }),
);

// Pont de test ISOLE sur un port libre, jamais 8790 (BACKLOG 6.17).
const pont = await demarrerPontDeTest({
  workspace: WS,
  env: { ROSTER_CHILD_PATH: ENFANT, BERLIOZ_USAGE_FIXTURE: FIXTURE },
});

// Le pont est MONO-CLIENT : la connexion de decor est EPHEMERE et refermee
// avant que la page ne prenne sa place.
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

// La barre haute ne se rend que si le moteur a repondu ET qu'au moins un agent
// existe (RosterWindow). DEUX agents : le compteur de flotte affiche un rapport,
// et un rapport a besoin de deux nombres distincts pour etre lisible.
for (const [slug, name] of [
  ["vigie", "Vigie"],
  ["frontia", "Frontia"],
]) {
  await rpc("agent.create", {
    slug,
    name,
    description: "decor du vecteur de barre haute",
    allowed_tools: ["Read"],
    claude_md: `# ${name}\n`,
  });
}

const srv = await startPreview({ command: pont.viteCommand() });

const BARRE = '[data-surface="barre-haute"]';
const LARGEURS = [1024, 1440, 2560];

/** Ce que la barre mesure d'elle-meme a une largeur donnee. Observe, ne juge pas. */
const sonde = () => {
  const h = document.querySelector('[data-surface="barre-haute"]');
  if (!h) return null;
  const cadre = h.getBoundingClientRect();
  // L'ANCETRE QUI COUPE. Un element peut etre entierement dans la BARRE et
  // pourtant ampute, parce que ce n'est pas la barre qui l'ecrete mais une
  // cellule intermediaire en `overflow: hidden`. Mesurer contre le mauvais
  // cadre rend un vert honnete et aveugle : c'est ce qui est arrive le
  // 2026-09-11, ou ce vecteur annoncait "aucun nombre coupe" pendant que la
  // capture 18-donnees-mesurees montrait le "%" de la jauge Semaine tranche.
  const coupeurRect = (el) => {
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const o = getComputedStyle(n).overflowX;
      if (o === "hidden" || o === "clip" || o === "auto" || o === "scroll") {
        return n.getBoundingClientRect();
      }
    }
    return cadre;
  };
  // ENTIEREMENT DEDANS OU ENTIEREMENT DEHORS. Un element qui porte un NOMBRE ne
  // supporte pas d'etre coupe : "68 %" ampute se lit "6 %", et l'interface a le
  // droit de ne pas montrer une valeur, jamais celui d'en montrer une autre.
  const chiffres = [...h.querySelectorAll("[data-chiffre]")].map((el) => {
    const r = el.getBoundingClientRect();
    // On mesure contre l'ancetre QUI COUPE, pas contre la barre : voir la note
    // sur `coupeur` plus bas. Contre la barre, un nombre ecrete par une cellule
    // intermediaire passe pour entier.
    const c = coupeurRect(el);
    return {
      quoi: el.getAttribute("data-chiffre"),
      entier: r.left >= c.left - 0.5 && r.right <= c.right + 0.5,
      dehors: r.left >= c.right || r.right <= c.left,
    };
  });
  const visible = (el) => !!el && getComputedStyle(el).display !== "none";
  // LA CELLULE DU QUOTA EST LA SEULE QUI PUISSE COUPER. C'est elle qui porte
  // `overflow-hidden`, donc c'est chez elle - et pas sur la barre - que se lit
  // ce qui ne tient pas. Voir la note sur les proprietes structurelles, plus bas.
  const cell = h.querySelector('[data-cellule="quota"]');
  return {
    debordBarre: h.scrollWidth - h.clientWidth,
    coupeQuota: cell ? cell.scrollWidth - cell.clientWidth : null,
    // LARGEUR NATURELLE contre PLACE DISPONIBLE. `cell.scrollWidth` ne sert a
    // rien ici : la cellule est `flex-1`, donc elle s'etale sur tout l'espace
    // restant et rend toujours `scrollWidth === clientWidth` tant que ca tient.
    // On mesure donc le conteneur des jauges (`data-jauges`), qui n'est PAS
    // extensible et dont la largeur est celle de son contenu.
    placeQuota: cell
      ? {
          dispo: cell.clientWidth,
          // `scrollWidth` et non le rect : ce conteneur est un enfant de
          // flexbox, donc il SE RETRECIT (flex-shrink vaut 1 par defaut) et son
          // rect rend alors la largeur contrainte, pas celle qu'il lui faut.
          // Son `scrollWidth`, lui, porte la largeur reelle de ses enfants.
          requis: h.querySelector("[data-jauges]")?.scrollWidth ?? 0,
        }
      : null,
    debordPage: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    hauteur: Math.round(cadre.height),
    chiffres,
    // Les portes, relues DANS le DOM rendu et pas dans le source.
    onglets: [...h.querySelectorAll("nav button")].map((b) => (b.textContent ?? "").trim()),
    interrupteur: !!h.querySelector('button[data-action="basculer-theme"]'),
    marque: !!h.querySelector("img[aria-hidden='true']"),
    // Forme des jauges : combien portent encore une barre, et quel libelle est
    // rendu. `innerText` ne rend que ce qui est AFFICHE - les deux libelles
    // coexistent dans le DOM, un seul est peint.
    jauges: [...h.querySelectorAll("[data-jauge]")].map((j) => ({
      horizon: j.getAttribute("data-jauge"),
      infobulle: j.getAttribute("title") ?? "",
      barre: [...j.children].some((c) => c.tagName === "SPAN" && visible(c) && c.querySelector("span[style]")),
      texte: j.innerText.replace(/\s+/g, " ").trim(),
    })),
    texteBarre: h.innerText.replace(/\s+/g, " ").trim(),
    // LE COMPTE D'AGENTS (ordre 2026-09-15-2106, sous-lot 1) : le chiffre, le libelle
    // qui le suit, et l'infobulle qui garde le total declare.
    compte: (() => {
      const c = h.querySelector('[data-chiffre="agents"]');
      return c
        ? { chiffre: c.textContent.trim(), libelle: c.nextElementSibling?.textContent.trim() ?? null, infobulle: c.parentElement?.getAttribute("title") ?? "" }
        : null;
    })(),
    cellules: [...h.children].map((c) => `${(c.getAttribute("data-cellule") ?? c.tagName).toLowerCase()}=${Math.round(c.getBoundingClientRect().width)}`),
  };
};

/**
 * Joue le scenario aux trois largeurs et rend ce qui a ete OBSERVE, sans juger.
 * Le jugement est fait dehors, une fois sans levier et une fois avec : c'est la
 * seule facon d'EXIGER qu'un levier casse la propriete.
 */
async function jouer(sabotage = null) {
  const s = await launchPage({
    device: "desktop",
    reducedMotion: "reduce",
    ...(sabotage ? { initStorage: { "roster:ui-sabotage": sabotage } } : {}),
  });
  const erreursConsole = [];
  s.page.on("console", (m) => m.type() === "error" && erreursConsole.push(m.text()));
  s.page.on("pageerror", (e) => erreursConsole.push(String(e)));

  try {
    await s.page.setViewportSize({ width: 1440, height: 900 });
    await gotoWithRetry(s.page, srv.baseUrl, appMontee);
    // LA JAUGE ATTEND UNE MESURE, ET C'EST UNE ATTENTE SUR UN FAIT. Le moteur
    // lance sa premiere mesure au demarrage ; tant qu'elle n'a pas abouti, la
    // vue est "non-mesure" et l'ecran l'avoue. On attend donc le libelle du
    // slot 5 h plutot qu'un delai fixe - un delai aurait rendu ce vecteur
    // intermittent exactement comme 18-donnees-mesurees l'est aujourd'hui.
    await s.page
      .waitForFunction(
        () => (document.querySelector('[data-surface="barre-haute"]')?.innerText ?? "").includes("Quota 5 h"),
        null,
        { timeout: 30_000 },
      )
      .catch(() => {});
    await settle(s.page, { extraMs: 200 });

    const par = {};
    for (const w of LARGEURS) {
      await s.page.setViewportSize({ width: w, height: 700 });
      await s.page.waitForTimeout(250);
      par[w] = await s.page.evaluate(sonde);
    }
    // LE BALAYAGE (15/09, ordre 2026-09-15-2106). Les trois largeurs ci-dessus ne voient
    // pas ce qui se passe ENTRE elles, et c'est la que vivait un ecretage : les seuils de
    // la requete de conteneur valaient 380 et 560 px, sous la largeur que requierent les
    // formes qu'ils ouvrent (366 et 582 px). Mesure par sonde de balayage : sur la base
    // 974de4f, 1496 et 1504 de large ecretaient la cellule du quota (16 et 8 px) et cinq
    // autres largeurs passaient sous 24 px de marge ; avec le compte d'agents sans total,
    // la plage ecretee glissait vers 1464-1480. Ce vecteur etait vert aux trois largeurs
    // pendant tout ce temps. On balaie donc la plage entiere, par pas de 8.
    const balayage = [];
    for (let w = 1024; w <= 2560; w += 8) {
      await s.page.setViewportSize({ width: w, height: 700 });
      await s.page.waitForTimeout(60);
      const m = await s.page.evaluate(() => {
        const h = document.querySelector('[data-surface="barre-haute"]');
        const cell = h?.querySelector('[data-cellule="quota"]');
        if (!cell) return { dispo: 0, requis: 0, coupe: 0 };
        return { dispo: cell.clientWidth, requis: h.querySelector("[data-jauges]")?.scrollWidth ?? 0, coupe: cell.scrollWidth - cell.clientWidth };
      });
      balayage.push({ w, ...m });
    }
    return { par, balayage, erreursConsole };
  } finally {
    await s.close();
  }
}

const LIBELLES = ["Accueil", "Planning", "Graphe", "Projets", "Réglages"];

const v = await jouer();

// ---------------------------------------------------------------- PORTES
for (const w of LARGEURS) {
  const o = v.par[w];
  check(o !== null, `${w} : la barre haute est rendue (data-surface="barre-haute")`);
}
check(
  JSON.stringify(v.par[1440]?.onglets) === JSON.stringify(LIBELLES),
  `les cinq onglets portent leurs libelles francais, dans l'ordre : ${JSON.stringify(v.par[1440]?.onglets)}`,
);
// Les libelles doivent survivre A TOUTES les largeurs : c'est a 1024 qu'une
// refonte est tentee de les abreger, et c'est la que quinze vecteurs casseraient.
check(
  JSON.stringify(v.par[1024]?.onglets) === JSON.stringify(LIBELLES),
  `a 1024 les libelles des onglets sont INTACTS (ils sont des selecteurs) : ${JSON.stringify(v.par[1024]?.onglets)}`,
);
check(v.par[1024]?.interrupteur === true, "a 1024 la porte du theme est toujours la (data-action=basculer-theme)");
check(v.par[1024]?.marque === true, "a 1024 la plaque de la marque est rendue");
check(v.par[1440]?.hauteur === 72, `la barre fait 72 px de haut (design system 5.1) : ${v.par[1440]?.hauteur}`);

// ------------------------------------------------------------ PAS DE DEBORD
//
// DEUX PROPRIETES ICI, ET ELLES N'ONT PAS LE MEME POIDS. IL FAUT LE DIRE.
//
// "la barre ne deborde pas" est STRUCTURELLE : `<header>` porte `overflow-hidden`
// et la cellule du quota porte `container-type: inline-size`, donc son contenu ne
// peut PAS pousser la barre. Cette assertion ne peut pas rougir - mesure du
// 2026-09-11, elle rend 0 px meme sous un levier qui remet la forme pleine. On
// la garde comme controle du CADRE (une page qui defile horizontalement serait un
// vrai defaut), pas comme preuve de la mise en page.
//
// "rien n'est coupe" est la vraie propriete, et c'est celle qui peut rougir : ce
// que la barre ne peut pas pousser dehors, elle le CACHE - "ca ne defile pas, ca
// disparait", exactement le mecanisme du defaut du 10/09 (483 px avales en
// silence). Elle se lit sur la cellule du quota, seule porteuse de l'ecretage.
for (const w of LARGEURS) {
  const o = v.par[w] ?? {};
  check(
    o.debordBarre <= 0 && o.debordPage <= 0,
    `a ${w} rien ne deborde (barre ${o.debordBarre} px, page ${o.debordPage} px) [propriete STRUCTURELLE, ne sait pas rougir]`,
  );
  check(
    o.coupeQuota === 0,
    `a ${w} la cellule du quota ne CACHE rien : tout son contenu tient dedans (${o.coupeQuota} px ecretes ; place ${o.placeQuota?.requis}/${o.placeQuota?.dispo} px)`,
  );
  // UNE MARGE, PAS UN EFFLEUREMENT. La bascule vers la forme compacte est
  // decidee par une requete de conteneur, donc par un SEUIL en dur ; si la
  // forme pleine tient a deux pixels pres, le moindre element ajoute a la
  // barre (un badge de decision qui apparait, un libelle d'onglet plus long
  // dans une autre langue) la fait ecreter en silence. Mesure du 2026-09-11 :
  // c'est exactement ce qui est arrive - ce vecteur etait vert avec son decor
  // a deux agents pendant que la capture 18-donnees-mesurees, dont le decor
  // porte un badge de decision, montrait le "%" de la jauge Semaine tranche.
  check(
    (o.placeQuota?.dispo ?? 0) - (o.placeQuota?.requis ?? 0) >= 24,
    `a ${w} la forme choisie garde au moins 24 px de marge (dispo ${o.placeQuota?.dispo}, requis ${o.placeQuota?.requis})`,
  );
}
// AUCUN NOMBRE COUPE, aux trois largeurs. Le compte est affiche : un vert sur
// zero porteur ne prouverait rien (une barre vide passerait).
for (const w of LARGEURS) {
  const c = v.par[w]?.chiffres ?? [];
  check(
    c.length >= 3 && c.every((x) => x.entier || x.dehors),
    `a ${w} aucun des ${c.length} nombres de la barre n'est coupe en deux : ${c
      .map((x) => `${x.quoi}${x.entier ? "" : x.dehors ? " (hors cadre)" : " COUPE"}`)
      .join(", ")}`,
  );
}

// --------------------------------------------------- FORME COMPACTE A 1024
const j1024 = v.par[1024]?.jauges ?? [];
const j1440 = v.par[1440]?.jauges ?? [];
check(j1024.length === 2 && j1440.length === 2, `les deux jauges sont mesurees et rendues (1024 : ${j1024.length}, 1440 : ${j1440.length})`);
check(
  j1024.every((j) => j.barre === false),
  "a 1024 les jauges sont en CARRE COMPACT : plus de barre, le pourcentage seul",
);
check(
  j1440.every((j) => j.barre === true),
  "a 1440 les jauges retrouvent leur barre hachuree",
);
// LE LIBELLE DU MOTEUR NE DOIT JAMAIS ETRE RENDU DANS LA BARRE, A AUCUNE
// LARGEUR. La barre porte les libelles de la maquette V7 ("5 H", "Semaine") ;
// "Quota 5 h" / "Quota semaine" sont les noms que le MOTEUR donne a ses slots,
// et ils ont demenage dans l'infobulle (ecart nomme, voir JaugeQuota.tsx).
for (const w of LARGEURS) {
  check(
    !(v.par[w]?.texteBarre ?? "").includes("Quota semaine"),
    `a ${w} le libelle du moteur n'encombre pas la barre : ${v.par[w]?.texteBarre}`,
  );
}
check(
  (v.par[1024]?.texteBarre ?? "").includes("Sem ") && (v.par[1024]?.texteBarre ?? "").includes("5 H"),
  `a 1024 les libelles compacts (5 H, Sem) prennent la place : ${v.par[1024]?.texteBarre}`,
);
check(
  (v.par[1440]?.texteBarre ?? "").includes("Semaine"),
  `a 1440 le libelle de barre revient en entier ("Semaine") : ${v.par[1440]?.texteBarre}`,
);
// RIEN N'EST PERDU, ET C'EST CA QU'IL FAUT PROUVER. Un libelle raccourci n'est
// acceptable que si le nom complet reste atteignable : sans cette assertion,
// "on a raccourci" serait indiscernable de "on a jete".
for (const w of LARGEURS) {
  const bulles = (v.par[w]?.jauges ?? []).map((j) => j.infobulle);
  check(
    bulles.length === 2 &&
      bulles.some((b) => b.startsWith("Quota 5 h")) &&
      bulles.some((b) => b.startsWith("Quota semaine")),
    `a ${w} l'infobulle de chaque jauge porte le libelle du moteur MOT POUR MOT : ${JSON.stringify(bulles)}`,
  );
}

// LE COMPTE D'AGENTS, SANS TOTAL (ordre 2026-09-15-2106, sous-lot 1, decision de
// Matteo du 15/09 : « le but est de voir le nombre qui tourne »). Le chiffre seul et
// le libelle accorde, aux trois largeurs ; le total declare reste dans l'infobulle
// (D7). Decor : deux agents, aucun demarre, donc « 0 actif » au singulier. Le pluriel
// est juge par verify:flotte (1bis), dont le decor fait tourner deux agents.
// PAS DE LEVIER : c'est une decision de FORME, pas une garantie de securite,
// d'integrite, de livraison ou de persistance (regle 9). Nomme dans la PR.
for (const w of LARGEURS) {
  const c = v.par[w]?.compte;
  check(c?.chiffre === "0" && c?.libelle === "actif", `a ${w} le compte d'agents est le chiffre seul, accorde (${JSON.stringify(c)})`);
}
check(
  /sur 2 déclarés\./.test(v.par[1440]?.compte?.infobulle ?? ""),
  `l'infobulle du compte garde le total declare (${v.par[1440]?.compte?.infobulle})`,
);
// LES DEUX POURCENTAGES SURVIVENT A LA COMPRESSION : c'est la donnee, la barre
// n'en est que l'image. Valeurs de la fixture, donc deterministes.
for (const w of LARGEURS) {
  const t = v.par[w]?.texteBarre ?? "";
  check(t.includes("68 %") && t.includes("24 %"), `a ${w} les deux pourcentages sont peints en clair : ${t}`);
}
check(v.erreursConsole.length === 0, `aucune erreur console : ${v.erreursConsole.join(" | ")}`);

// ------------------------------------------------------------ FALSIFICATION
//
// Le levier remet le defaut du 10/09. Ce qui doit rougir est le DEBORD ; les
// portes, elles, restent intactes (le levier ne touche qu'a la compressibilite),
// et c'est normal : un levier qui casserait tout ne dirait pas ce qu'il casse.
const f = await jouer("barre-jauges-jamais-compactes");
check(
  (f.par[1024]?.coupeQuota ?? 0) > 0,
  `SOUS LEVIER la cellule du quota CACHE une partie de son contenu a 1024 - le temoin sait rougir (ecretage mesure : ${LARGEURS.map(
    (w) => `${w}:${f.par[w]?.coupeQuota}px`,
  ).join(", ")})`,
);
// LE LIBELLE COUPE REVIENT, et c'est le defaut nomme dans l'ordre du lot. Sous
// levier, la forme pleine est imposee : "Quota semaine" est rendu a 1024, dans
// une cellule qui n'a pas la place de le porter.
check(
  (f.par[1024]?.texteBarre ?? "").includes("Semaine"),
  `SOUS LEVIER la forme pleine revient a 1024, la ou elle ne tient pas : ${f.par[1024]?.texteBarre}`,
);
// Le meme levier ne doit PAS deborder a 2560 : la place y suffit meme sans
// forme compacte. Un levier qui rougirait a TOUTES les largeurs mesurerait sa
// propre presence, pas la propriete - il rendrait la meme chose si le code
// n'avait aucun garde.
check(
  (f.par[2560]?.coupeQuota ?? 0) === 0,
  `SOUS LEVIER rien n'est encore cache a 2560 (${f.par[2560]?.coupeQuota} px) : le levier casse la forme COMPACTE la ou la place manque, il ne casse pas la barre partout`,
);

// ------------------------------------------------------------- LE BALAYAGE
//
// A AUCUNE largeur de 1024 a 2560 (pas de 8) la cellule du quota n'ecrete, et la forme
// rendue garde ses 24 px de marge. Voir `jouer()` pour la mesure qui l'a fait ajouter
// (15/09). Une preuve sur zero largeur, ou sur une jauge jamais rendue (requis a 0,
// donc une marge qui vaudrait toute la place), rougit au lieu de passer.
{
  const b = v.balayage ?? [];
  const fautives = b.filter((x) => x.coupe > 0 || x.dispo - x.requis < 24);
  check(
    b.length === 193 && b.every((x) => x.requis > 0) && fautives.length === 0,
    `balayage de ${b.length} largeurs (1024 a 2560, pas de 8) : aucune n'ecrete la cellule du quota ni ne passe sous 24 px de marge (fautives : ${fautives.map((x) => `${x.w}:${x.dispo}/${x.requis}${x.coupe > 0 ? ` coupe ${x.coupe}` : ""}`).join(" ") || "aucune"})`,
  );
  // TEMOIN : sous le levier, la forme pleine avec l'heure est imposee partout ; la ou la
  // place manque, le balayage DOIT voir l'ecretage.
  const coupees = (f.balayage ?? []).filter((x) => x.coupe > 0);
  check(
    coupees.length > 0,
    `SOUS LEVIER le balayage voit l'ecretage : ${coupees.length} largeur(s) coupee(s), de ${coupees[0]?.w} a ${coupees.at(-1)?.w} - le balayage sait rougir`,
  );
}

srv.stop();
await pont.arreter();
done();
