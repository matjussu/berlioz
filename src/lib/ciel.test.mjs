// CIEL DE L'ACCUEIL (lot 1a) : l'etat horaire et les palettes, purs et node-testables.
//
// LA GARANTIE : le ciel suit l'heure du poste, aux bornes de la maquette, en
// bandes franches. Le defaut le plus probable d'un ciel est de ne pas bouger ;
// le levier `ciel-toujours-jour` le remet (injecte ici depuis ROSTER_SABOTAGE,
// comme le composant l'injecte depuis localStorage).
//
//   ROSTER_SABOTAGE=ciel-toujours-jour  -> C1 ROUGIT
//
// C2 a C4 jugent la FORME des palettes et du degrade, que le levier ne touche
// pas : ils restent verts sous levier, et c'est voulu.
//
// CE QUE CE FICHIER NE GARANTIT PLUS, ET POURQUOI (12/09/2026).
// C5 exigeait 3:1 pour les chiffres et le deux-points contre le CONTOUR de
// l'horloge, et C6 etait son temoin : sans contour, le jour passe sous le
// seuil. Matteo a retire le contour le 12/09 (ordre "retouches accueil",
// point 5), SANS reserve de contraste : l'horloge s'appuie desormais sur son
// ombre portee seule, et une ombre DECALEE ne compte pas pour WCAG.
//
// Les deux tests ne sont donc pas simplement supprimes - une garantie qui
// disparait en silence laisse croire qu'elle tient encore. C5 est remplace par
// C5', qui MESURE les memes ratios et les ECRIT, sans en faire une condition :
// le chiffre reste dans la trace, et quiconque voudra revenir sur l'arbitrage
// le lira sans avoir a le recalculer. C6 devient C6', qui garde la seule
// propriete encore vraie et encore utile : les puces de date et de fuseau, elles,
// ont un fond opaque et doivent tenir 4,5:1.

import { test } from "node:test";
import assert from "node:assert/strict";
import { etatCiel, fondCiel, variablesCiel, ETATS_CIEL, PALETTES_CIEL } from "./ciel.mjs";

const actifs = new Set((process.env.ROSTER_SABOTAGE ?? "").split(",").map((s) => s.trim()));
const sabote = actifs.has("ciel-toujours-jour");
const etat = (h) => etatCiel(h, { sabote });

test("C1 - les quatre etats, a leurs bornes exactes", () => {
  const attendu = {
    0: "nuit",
    5: "nuit",
    6: "aube",
    8: "aube",
    9: "jour",
    17: "jour",
    18: "crepuscule",
    20: "crepuscule",
    21: "nuit",
    23: "nuit",
  };
  for (const [h, e] of Object.entries(attendu)) {
    assert.equal(etat(Number(h)), e, `a ${h} h`);
  }
});

test("C2 - des bandes FRANCHES : chaque bande commence ou finit la precedente, de 0 a 100 %", () => {
  for (const e of ETATS_CIEL) {
    const { bandes } = PALETTES_CIEL[e];
    assert.ok(bandes.length >= 1, `${e} : au moins une bande`);
    assert.equal(bandes.at(-1)[1], 100, `${e} : la derniere bande finit a 100 %`);
    const fond = fondCiel(e);
    if (bandes.length === 1) {
      assert.equal(fond, bandes[0][0], `${e} : une bande seule est une couleur pleine`);
      continue;
    }
    // Chaque arret porte DEUX positions (debut et fin) : c'est ce qui interdit
    // toute zone de melange entre deux couleurs voisines.
    const arrets = [...fond.matchAll(/(#[0-9A-F]{6}) (\d+)% (\d+)%/gi)].map((m) => [m[1], +m[2], +m[3]]);
    assert.equal(arrets.length, bandes.length, `${e} : un arret par bande`);
    arrets.forEach(([, debut], i) => {
      assert.equal(debut, i === 0 ? 0 : arrets[i - 1][2], `${e} : la bande ${i} commence ou finit la precedente`);
    });
  }
});

test("C3 - la forme : quatre etats, chacun avec sa palette complete", () => {
  // Une preuve sur zero etat passerait tout le reste : on exige le compte.
  assert.deepEqual([...ETATS_CIEL], ["aube", "jour", "crepuscule", "nuit"]);
  for (const e of ETATS_CIEL) {
    const v = variablesCiel(e);
    for (const cle of ["--ciel-fond", "--ciel-nuage-1", "--ciel-nuage-2", "--ciel-etoile", "--ciel-encre", "--ciel-ombre-horloge", "--rk-ombre"]) {
      assert.ok(v[cle], `${e} : ${cle} est pose`);
    }
    // LE CONTOUR EST PARTI, ET ON EXIGE QU'IL NE REVIENNE PAS PAR HASARD : une
    // variable orpheline reposee sans decision reproduirait le contour sans que
    // personne n'ait tranche a nouveau (retrait du 12/09).
    assert.equal(v["--ciel-contour"], undefined, `${e} : plus de --ciel-contour`);
    assert.equal(PALETTES_CIEL[e].contour, undefined, `${e} : plus de contour dans la palette`);
  }
});

test("C4 - les etoiles : la nuit en porte, le jour non", () => {
  assert.notEqual(PALETTES_CIEL.nuit.etoile, "transparent");
  assert.equal(PALETTES_CIEL.jour.etoile, "transparent");
});

// Contraste WCAG, meme formule que verify/contraste-clair.verif.mjs.
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c) => {
  c /= 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const lum = (rgb) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
const ratio = (a, b) => {
  const [x, y] = [lum(hex(a)), lum(hex(b))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
/** L'ombre portee est en rgba() : on ne mesure que sa teinte, composee opaque. */
const composer = (rgba, dessous) => {
  const [r, g, b, a = 1] = rgba.match(/[\d.]+/g).map(Number);
  const [R, G, B] = hex(dessous);
  const v = (x, X) => Math.round(X + a * (x - X));
  return `#${[v(r, R), v(g, G), v(b, B)].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
};
const ORANGE = "#FF4A00";

test("C5' - MESURE SANS SEUIL : ce que l'horloge vaut depuis le retrait du contour", () => {
  // CE TEST N'EXIGE RIEN, ET C'EST VOLONTAIRE. Il remplace l'ancien C5, qui
  // exigeait 3:1 contre le contour ; le contour est parti sur decision de Matteo
  // du 12/09, sans reserve de contraste. Transformer cette exigence en son
  // inverse ("l'horloge DOIT rester sous le seuil") serait absurde ; la
  // supprimer ferait disparaitre le chiffre avec elle. On le mesure donc, et on
  // l'ecrit : la bande la plus claire de chaque ciel, contre l'encre des
  // chiffres et contre l'orange du deux-points.
  const releve = [];
  for (const e of ETATS_CIEL) {
    const { encre, bandes } = PALETTES_CIEL[e];
    const claire = bandes.reduce((m, [c]) => (lum(hex(c)) > lum(hex(m)) ? c : m), bandes[0][0]);
    releve.push(
      `${e} : chiffres ${ratio(encre, claire).toFixed(2)}:1, deux-points ${ratio(ORANGE, claire).toFixed(2)}:1 (bande ${claire})`,
    );
  }
  // Le compte, a cote du releve : une mesure sur zero ciel ne dirait rien.
  assert.equal(releve.length, 4, "les quatre ciels sont mesures");
  console.log("      C5' contrastes de l'horloge, sans contour (aucun seuil exige) :\n        " + releve.join("\n        "));
});

test("C6' - les puces de date et de fuseau, elles, gardent leur seuil (4,5:1 sur fond opaque)", () => {
  // LA PROPRIETE QUI SURVIT AU RETRAIT DU CONTOUR. Les puces ne sont pas posees
  // sur le degrade : elles ont leur propre fond, `ombreHorloge`, et il est assez
  // opaque pour etre juge. C'est donc une vraie exigence, et elle a du mordant -
  // elle rougirait si on eclaircissait ce fond en cherchant a l'alleger.
  for (const e of ETATS_CIEL) {
    const { encre, ombreHorloge, bandes } = PALETTES_CIEL[e];
    const claire = bandes.reduce((m, [c]) => (lum(hex(c)) > lum(hex(m)) ? c : m), bandes[0][0]);
    const fond = composer(ombreHorloge, claire);
    const r = ratio(encre, fond);
    assert.ok(r >= 4.5, `${e} : puce sur son fond compose ${r.toFixed(2)}:1 (fond ${fond} sur bande ${claire})`);
  }
});
