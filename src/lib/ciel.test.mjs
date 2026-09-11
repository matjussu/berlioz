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
const ORANGE = "#FF4A00";

test("C5 - l'horloge se lit contre son CONTOUR dans les quatre ciels (seuil grand texte 3:1)", () => {
  for (const e of ETATS_CIEL) {
    const { encre, contour } = PALETTES_CIEL[e];
    assert.ok(ratio(encre, contour) >= 3, `${e} : chiffres contre contour ${ratio(encre, contour).toFixed(2)}:1`);
    assert.ok(ratio(ORANGE, contour) >= 3, `${e} : deux-points contre contour ${ratio(ORANGE, contour).toFixed(2)}:1`);
  }
});

test("C6 - TEMOIN : sans le contour, la bande la plus claire du jour ne tient pas le seuil", () => {
  // Si cette assertion rougissait, le contour ne porterait plus rien : la
  // mesure de C5 serait vraie sans lui, et C5 ne prouverait plus sa necessite.
  const claire = PALETTES_CIEL.jour.bandes.at(-1)[0];
  assert.ok(ratio(PALETTES_CIEL.jour.encre, claire) < 3, `jour : chiffres sur ${claire} ${ratio(PALETTES_CIEL.jour.encre, claire).toFixed(2)}:1`);
  assert.ok(ratio(ORANGE, claire) < 3, `jour : deux-points sur ${claire} ${ratio(ORANGE, claire).toFixed(2)}:1`);
});
