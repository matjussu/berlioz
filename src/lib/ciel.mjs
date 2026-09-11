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
// UNE SEULE VALEUR N'EST PAS DE LA MAQUETTE : `contour`. Les chiffres blancs de
// l'horloge ne tiennent pas le seuil de 3:1 contre les bandes claires (mesure du
// 11/09, formule de verify/contraste-clair : aube 1,71:1, jour 1,74:1,
// crepuscule 2,04:1), et une ombre DECALEE ne compte pas pour WCAG. L'horloge
// porte donc un contour dur de 2 px, OPAQUE, a la teinte de base de son ombre :
// le texte se lit contre lui, quelle que soit la bande dessous - un contour ou
// un halo comme fond du texte est admis par Understanding 1.4.3, et la mesure
// se fait contre lui (arbitrage Jarvis du 11/09, option A). Les ratios sont
// mesures par src/lib/ciel.test.mjs (C5), pas recopies ici ; C5 couvre aussi le
// deux-points orange, qui tient le seuil contre ce contour OPAQUE alors qu'il ne
// le tenait pas contre l'ombre translucide composee sur la bande.
export const PALETTES_CIEL = Object.freeze({
  aube: Object.freeze({
    bandes: [["#38306A", 22], ["#6A4480", 42], ["#A85C7E", 62], ["#E08266", 82], ["#F5B06A", 100]],
    nuage1: "#F6C9A8",
    nuage2: "#7C5488",
    etoile: "#F5B06A",
    encre: "#FFF4E6",
    ombreCarte: "rgba(56, 48, 106, .75)",
    ombreHorloge: "rgba(46, 32, 78, .75)",
    contour: "#2E204E",
  }),
  jour: Object.freeze({
    bandes: [["#5D9AE0", 30], ["#6FA8E8", 60], ["#85B9EF", 85], ["#9CC9F4", 100]],
    nuage1: "#FFFFFF",
    nuage2: "#BFD9F6",
    etoile: "transparent",
    encre: "#FFFFFF",
    ombreCarte: "rgba(23, 52, 92, .65)",
    ombreHorloge: "rgba(23, 52, 92, .8)",
    contour: "#17345C",
  }),
  crepuscule: Object.freeze({
    bandes: [["#1A1030", 24], ["#4A1A40", 46], ["#8E2A34", 68], ["#D8542A", 86], ["#FF8C3C", 100]],
    nuage1: "#FFAA6E",
    nuage2: "#5C2246",
    etoile: "#FFAA6E",
    encre: "#FFEEDC",
    ombreCarte: "rgba(26, 16, 48, .8)",
    ombreHorloge: "rgba(26, 16, 48, .85)",
    contour: "#1A1030",
  }),
  nuit: Object.freeze({
    bandes: [["#151412", 100]],
    nuage1: "#34332F",
    nuage2: "#232220",
    etoile: "#6B6963",
    encre: "#F5F5F2",
    ombreCarte: "rgba(0, 0, 0, .5)",
    ombreHorloge: "rgba(0, 0, 0, .6)",
    contour: "#000000",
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
    "--ciel-contour": p.contour,
    "--rk-ombre": p.ombreCarte,
  };
}
