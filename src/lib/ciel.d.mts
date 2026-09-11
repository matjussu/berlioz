// Types du ciel de l'accueil (lot 1a). Module en .mjs pour rester chargeable
// par node (vecteur) ET par le navigateur. Meme patron que rideau.d.mts.

export type EtatCiel = "aube" | "jour" | "crepuscule" | "nuit";

export interface PaletteCiel {
  /** [couleur, fin en % de la hauteur], de haut en bas. */
  bandes: [string, number][];
  nuage1: string;
  nuage2: string;
  etoile: string;
  encre: string;
  ombreCarte: string;
  ombreHorloge: string;
  /** Contour dur et opaque de l'horloge : ce qui porte sa lisibilite. */
  contour: string;
}

export const ETATS_CIEL: readonly EtatCiel[];
export const PALETTES_CIEL: Readonly<Record<EtatCiel, Readonly<PaletteCiel>>>;

export function etatCiel(heure: number, o?: { sabote?: boolean }): EtatCiel;
export function fondCiel(etat: EtatCiel): string;
export function variablesCiel(etat: EtatCiel): Record<string, string>;
