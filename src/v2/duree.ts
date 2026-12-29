/** Depuis combien de temps, en un mot court : « à l'instant », « 4 min », « 3 h », « 2 j ». */
export function duree(iso: string, maintenant: number): string {
  const s = Math.max(0, Math.floor((maintenant - Date.parse(iso)) / 1000));
  if (Number.isNaN(s)) return "";
  if (s < 60) return "à l'instant";
  const min = Math.floor(s / 60);
  if (min < 60) return `${min}\u00a0min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h}\u00a0h` : `${Math.floor(h / 24)}\u00a0j`;
}
