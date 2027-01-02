// Les messages qui passent d'un agent à l'autre sur le graphe : un point court le long du trait, puis le
// trait reste plein un moment.

/** Un passage. `at` : l'instant où il a été vu. */
export interface Pulse {
  id: string;
  from: string;
  to: string;
  at: number;
}

/** La clé d'un trait, la même dans les deux sens. */
export const cleArete = (a: string, b: string): string => (a < b ? `${a}\t${b}` : `${b}\t${a}`);

/** Par trait, l'instant du dernier passage. */
export function traficDepuisPulses(pulses: Pulse[]): Record<string, number> {
  const t: Record<string, number> = {};
  for (const p of pulses) {
    const k = cleArete(p.from, p.to);
    if (t[k] == null || p.at > t[k]) t[k] = p.at;
  }
  return t;
}

/** Les passages dont le point court encore. */
export function pulsesActifs(pulses: Pulse[], now: number, dureeMs: number): Pulse[] {
  return pulses.filter((p) => now - p.at < dureeMs);
}

/** Quand redessiner le graphe : image par image tant qu'un point court (`enCourse`), sinon dans `dansMs`,
 *  quand le prochain trait plein redevient pointillé. Au repos, jamais (`null`). */
export function prochainReveil(
  pulses: Pulse[],
  now: number,
  { dureeMs, fenetreMs }: { dureeMs: number; fenetreMs: number },
): { enCourse: boolean; dansMs: number | null } {
  let dansMs: number | null = null;
  for (const at of Object.values(traficDepuisPulses(pulses))) {
    const reste = at + fenetreMs + 1 - now;
    if (reste > 0 && (dansMs == null || reste < dansMs)) dansMs = reste;
  }
  return { enCourse: pulsesActifs(pulses, now, dureeMs).length > 0, dansMs };
}
