/** Ce que montre le sismographe d'un agent, en minutes. */
export const FENETRE_MIN = 10;

/** Les actions tombées dans la fenêtre, placées de 0 (il y a dix minutes) à 100 (maintenant). `null` quand
 *  l'activité n'est pas mesurée : une bande vide se lirait « il n'a rien fait ». */
export function traitsSismo(
  activite: { mesure?: boolean; entrees?: { at: string; sens: string }[] } | null | undefined,
  fin: number,
  fenetreMin = FENETRE_MIN,
): { x: number; sens: string }[] | null {
  if (!activite?.mesure) return null;
  const debut = fin - fenetreMin * 60_000;
  return (activite.entrees ?? [])
    .map((e) => ({ t: Date.parse(e.at), sens: e.sens }))
    .filter((e) => Number.isFinite(e.t) && e.t >= debut && e.t <= fin)
    .map((e) => ({ x: Math.round(((e.t - debut) / (fin - debut)) * 10000) / 100, sens: e.sens }));
}
