/** Depuis combien de temps, en un mot court : « just now », « 4 min », « 3 h », « 2 d ». */
export function duree(iso: string, maintenant: number): string {
  const s = Math.max(0, Math.floor((maintenant - Date.parse(iso)) / 1000));
  if (Number.isNaN(s)) return "";
  if (s < 60) return "just now";
  const min = Math.floor(s / 60);
  if (min < 60) return `${min}\u00a0min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h}\u00a0h` : `${Math.floor(h / 24)}\u00a0d`;
}
