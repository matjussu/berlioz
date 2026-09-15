// Types du buffer de pulses (Lot 3). Module .mjs chargeable par node (vecteur) ET
// par le navigateur. Meme patron que graphe-layout.d.mts / trafic-fil.d.mts.

/** Un echange bus.message capture pour l'animation. `at` = instant de reception. */
export interface Pulse {
  id: string;
  from: string;
  to: string;
  at: number;
}

/** Clef canonique d'une arete (paire triee), ex "a\tb". */
export declare function cleArete(a: string, b: string): string;

export declare function capterPulse(
  pulses: Pulse[],
  agents: Record<string, unknown>,
  envelope: { id: string; from: string; to: string; ts?: string; type?: string },
  opts?: { at?: number; max?: number },
): Pulse[];

/** { clefArete -> dernier at } pour styleArete. */
export declare function traficDepuisPulses(pulses: Pulse[]): Record<string, number>;

/** Les pulses dont le paquet circule encore (age < duree). */
export declare function pulsesActifs(pulses: Pulse[], now: number, dureeMs: number): Pulse[];

/** Echeances de redessin : un paquet en course (images) et la prochaine fin de fraicheur (minuteur). */
export declare function prochainReveil(
  pulses: Pulse[],
  now: number,
  opts: { dureeMs: number; fenetreMs: number },
): { enCourse: boolean; dansMs: number | null };
