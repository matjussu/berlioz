// LE CIEL DE L'ACCUEIL : l'etat horaire, derive de l'heure du poste.
//
// Refonte V7, lot 1a. Maquette `berlioz-home.html` l.151-253 et l.969-978,
// design system 2.4. Le ciel est une FENETRE, pas un composant : c'est la seule
// surface du produit qui ait droit a la polychromie, en bandes FRANCHES (jamais
// de fondu, logique pixel), et il n'est PAS inverse en mode sombre - il suit
// l'heure dans les deux modes (design system 2.3).
//
// QUATRE ETATS, aux bornes de la maquette (l.971-976) :
//   aube         6 h <= h <  9 h
//   jour         9 h <= h < 18 h
//   crepuscule  18 h <= h < 21 h
//   nuit        sinon
//
// Module PUR : il recoit l'heure, il ne lit aucune horloge. C'est le composant
// qui la lui donne, par la meme source que la barre haute et le rideau
// (`useHeureMinute`, lib/horloge.ts) : trois horloges qui ne peuvent pas
// diverger, et une heure epinglable sous harnais.

export const ETATS_CIEL = Object.freeze(["aube", "jour", "crepuscule", "nuit"]);

/**
 * L'etat du ciel pour une heure locale (0-23).
 *
 * @param {number} heure
 * @param {{ sabote?: boolean }} [o] levier `ciel-toujours-jour`, INJECTE par
 *        l'appelant (uiSabotage est localStorage-only, donc inerte sous node)
 * @returns {"aube" | "jour" | "crepuscule" | "nuit"}
 */
export function etatCiel(heure, { sabote = false } = {}) {
  // LE DEFAUT LE PLUS PROBABLE D'UN CIEL : il ne bouge pas. Le levier le remet
  // - un ciel fige sur le jour, quelle que soit l'heure.
  if (sabote) return "jour";
  const h = Math.floor(heure);
  if (h >= 6 && h < 9) return "aube";
  if (h >= 9 && h < 18) return "jour";
  if (h >= 18 && h < 21) return "crepuscule";
  return "nuit";
}

// LES PALETTES, telles quelles de la maquette (l.158-214). Des DONNEES et non du
// CSS, pour deux raisons : le composant les pose en variables sur le ciel, et
// les tests peuvent en MESURER les contrastes. Chaque bande est [couleur, fin en
// % de la hauteur] ; elle commence ou finit la precedente.
//
// L'HORLOGE N'A PLUS DE CONTOUR, ET CE QUI LE JUSTIFIAIT A ETE RETIRE AVEC LUI.
// Jusqu'au 12/09/2026, une valeur hors maquette, `contour`, portait un contour
// dur de 2 px en huit directions sous les chiffres : les chiffres clairs ne
// tiennent pas 3:1 contre les bandes claires (mesure du 11/09, formule de
// verify/contraste-clair : aube 1,71:1, jour 1,74:1, crepuscule 2,04:1), et un
// contour opaque est admis comme fond du texte par Understanding 1.4.3.
//
// Matteo a tranche le 12/09 (ordre "retouches accueil", point 5) : le contour
// part, SANS reserve de contraste, et c'est l'ombre portee qui appuie les
// chiffres. Ce qu'il faut dire noir sur blanc plutot que de le laisser deviner :
// une ombre DECALEE ne compte pas pour WCAG, donc la grande horloge ne tient
// PLUS le seuil de 3:1 contre ses bandes claires. Ce n'est pas un oubli, c'est
// un arbitrage de style assume, et les ratios reels restent mesures et affiches
// par verify/ciel.verif.mjs pour que le chiffre ne disparaisse pas avec la
// garantie. Les puces de date et de fuseau, elles, gardent leur seuil de 4,5:1
// mesure : elles ont un fond opaque a elles.
//
// `ombreHorloge` a donc ete APPUYEE au meme geste (opacites montees) : elle
// porte seule la lisibilite, et elle sert aussi de fond aux deux puces, dont le
// contraste ne peut qu'y gagner. Le decalage reste 6 px sans flou (design
// system 4) : on appuie par l'opacite, jamais par un halo.
export const PALETTES_CIEL = Object.freeze({
  aube: Object.freeze({
    bandes: [["#38306A", 22], ["#6A4480", 42], ["#A85C7E", 62], ["#E08266", 82], ["#F5B06A", 100]],
    nuage1: "#F6C9A8",
    nuage2: "#7C5488",
    etoile: "#F5B06A",
    encre: "#FFF4E6",
    ombreCarte: "rgba(56, 48, 106, .75)",
    ombreHorloge: "rgba(46, 32, 78, .9)",
  }),
  jour: Object.freeze({
    bandes: [["#5D9AE0", 30], ["#6FA8E8", 60], ["#85B9EF", 85], ["#9CC9F4", 100]],
    nuage1: "#FFFFFF",
    nuage2: "#BFD9F6",
    etoile: "transparent",
    encre: "#FFFFFF",
    ombreCarte: "rgba(23, 52, 92, .65)",
    ombreHorloge: "rgba(23, 52, 92, .9)",
  }),
  crepuscule: Object.freeze({
    bandes: [["#1A1030", 24], ["#4A1A40", 46], ["#8E2A34", 68], ["#D8542A", 86], ["#FF8C3C", 100]],
    nuage1: "#FFAA6E",
    nuage2: "#5C2246",
    etoile: "#FFAA6E",
    encre: "#FFEEDC",
    ombreCarte: "rgba(26, 16, 48, .8)",
    ombreHorloge: "rgba(26, 16, 48, .92)",
  }),
  nuit: Object.freeze({
    bandes: [["#151412", 100]],
    nuage1: "#34332F",
    nuage2: "#232220",
    etoile: "#6B6963",
    encre: "#F5F5F2",
    ombreCarte: "rgba(0, 0, 0, .5)",
    ombreHorloge: "rgba(0, 0, 0, .8)",
  }),
});

/**
 * Le fond du ciel en BANDES FRANCHES : chaque couleur tient de la fin de la
 * precedente a sa propre fin, sans aucune zone de melange. Une seule bande (la
 * nuit) rend une couleur pleine.
 *
 * @param {"aube" | "jour" | "crepuscule" | "nuit"} etat
 * @returns {string}
 */
export function fondCiel(etat) {
  const { bandes } = PALETTES_CIEL[etat];
  if (bandes.length === 1) return bandes[0][0];
  let debut = 0;
  const arrets = bandes.map(([couleur, fin]) => {
    const a = `${couleur} ${debut}% ${fin}%`;
    debut = fin;
    return a;
  });
  return `linear-gradient(180deg, ${arrets.join(", ")})`;
}

/**
 * Les variables CSS que le ciel pose sur lui-meme, et que ses enfants lisent.
 * `--rk-ombre` est SURCHARGEE ici : les cartes posees sur le ciel portent
 * l'ombre dure du systeme (`.rk-ombre-dure`), mais teintee par l'heure, comme
 * dans la maquette (`--cardshadow`).
 *
 * @param {"aube" | "jour" | "crepuscule" | "nuit"} etat
 * @returns {Record<string, string>}
 */
export function variablesCiel(etat) {
  const p = PALETTES_CIEL[etat];
  return {
    "--ciel-fond": fondCiel(etat),
    "--ciel-nuage-1": p.nuage1,
    "--ciel-nuage-2": p.nuage2,
    "--ciel-etoile": p.etoile,
    "--ciel-encre": p.encre,
    "--ciel-ombre-horloge": p.ombreHorloge,
    "--rk-ombre": p.ombreCarte,
  };
}
