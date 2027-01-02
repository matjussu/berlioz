// Le ciel de l'accueil suit l'heure : quatre états, en bandes franches, jamais de fondu.

export type EtatCiel = "aube" | "jour" | "crepuscule" | "nuit";

interface PaletteCiel {
  /** Couleur et fin en % de la hauteur, de haut en bas. */
  bandes: [couleur: string, fin: number][];
  nuage1: string;
  nuage2: string;
  etoile: string;
  encre: string;
  ombreCarte: string;
  ombreHorloge: string;
}

/** L'état du ciel pour une heure locale (0 à 23). */
export function etatCiel(heure: number): EtatCiel {
  if (heure >= 6 && heure < 9) return "aube";
  if (heure >= 9 && heure < 18) return "jour";
  if (heure >= 18 && heure < 21) return "crepuscule";
  return "nuit";
}

// La grande horloge ne tient pas 3:1 sur ses bandes claires (1,71 à 2,04:1) : l'ombre portée l'appuie, c'est
// un choix. La même ombre fait le fond des puces de date et de fuseau, qui tiennent 4,5:1 (ciel.test.mjs).
export const PALETTES_CIEL: Record<EtatCiel, PaletteCiel> = {
  aube: {
    bandes: [["#38306A", 22], ["#6A4480", 42], ["#A85C7E", 62], ["#E08266", 82], ["#F5B06A", 100]],
    nuage1: "#F6C9A8",
    nuage2: "#7C5488",
    etoile: "#F5B06A",
    encre: "#FFF4E6",
    ombreCarte: "rgba(56, 48, 106, .75)",
    ombreHorloge: "rgba(46, 32, 78, .9)",
  },
  jour: {
    bandes: [["#5D9AE0", 30], ["#6FA8E8", 60], ["#85B9EF", 85], ["#9CC9F4", 100]],
    nuage1: "#FFFFFF",
    nuage2: "#BFD9F6",
    etoile: "transparent",
    encre: "#FFFFFF",
    ombreCarte: "rgba(23, 52, 92, .65)",
    ombreHorloge: "rgba(23, 52, 92, .9)",
  },
  crepuscule: {
    bandes: [["#1A1030", 24], ["#4A1A40", 46], ["#8E2A34", 68], ["#D8542A", 86], ["#FF8C3C", 100]],
    nuage1: "#FFAA6E",
    nuage2: "#5C2246",
    etoile: "#FFAA6E",
    encre: "#FFEEDC",
    ombreCarte: "rgba(26, 16, 48, .8)",
    ombreHorloge: "rgba(26, 16, 48, .92)",
  },
  nuit: {
    bandes: [["#151412", 100]],
    nuage1: "#34332F",
    nuage2: "#232220",
    etoile: "#6B6963",
    encre: "#F5F5F2",
    ombreCarte: "rgba(0, 0, 0, .5)",
    ombreHorloge: "rgba(0, 0, 0, .8)",
  },
};

/** Les variables que le ciel pose sur lui-même. `--rk-ombre` : ses cartes portent l'ombre dure, teintée par
 *  l'heure. Le fond vient de trame.ts. */
export function variablesCiel(etat: EtatCiel): Record<string, string> {
  const p = PALETTES_CIEL[etat];
  return {
    "--ciel-nuage-1": p.nuage1,
    "--ciel-nuage-2": p.nuage2,
    "--ciel-etoile": p.etoile,
    "--ciel-encre": p.encre,
    "--ciel-ombre-horloge": p.ombreHorloge,
    "--rk-ombre": p.ombreCarte,
  };
}
