// Formatage francais pour le bandeau d'etat. Regle du projet : afficher la
// donnee MESUREE ; une valeur nulle veut dire "pas encore mesuree" et n'est
// jamais rendue comme un zero rassurant (on retourne le tiret cadratin doux).

import { maintenant } from "./horloge";

const NBSP = " "; // espace insecable, pour "1 M" et "il y a 4 min"

/** 14700 -> "14,7 k", 1_000_000 -> "1 M", null -> "—". */
export function formatTokens(n: number | null | undefined): string {
  if (n == null) return "—";
  if (n < 1000) return String(n);
  if (n < 1_000_000) {
    const k = n / 1000;
    const s = k < 100 ? k.toFixed(1) : String(Math.round(k));
    return `${s.replace(".", ",").replace(",0", "")}${NBSP}k`;
  }
  const m = n / 1_000_000;
  const s = m < 10 ? m.toFixed(1) : String(Math.round(m));
  return `${s.replace(".", ",").replace(",0", "")}${NBSP}M`;
}

/** "14,7 k / 1 M", ou "— / 1 M" si le numerateur n'est pas encore mesure. */
export function formatContext(
  used: number | null | undefined,
  window: number | null | undefined,
): string {
  return `${formatTokens(used)} / ${formatTokens(window)}`;
}

/** Ratio 0..1 pour la jauge de contexte, ou null si non mesurable. */
export function contextRatio(
  used: number | null | undefined,
  window: number | null | undefined,
): number | null {
  if (used == null || !window) return null;
  return Math.max(0, Math.min(1, used / window));
}

/** "il y a 4 min", "il y a 2 h", "hier 18:42", "à l'instant". */
export function formatRelative(iso: string | null | undefined, now = maintenant()): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "—";
  const diff = now - t;
  const min = Math.floor(diff / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il${NBSP}y${NBSP}a${NBSP}${min}${NBSP}min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il${NBSP}y${NBSP}a${NBSP}${h}${NBSP}h`;
  const d = new Date(t);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (h < 48) return `hier${NBSP}${hh}:${mm}`;
  const jours = Math.floor(h / 24);
  return `il${NBSP}y${NBSP}a${NBSP}${jours}${NBSP}j`;
}

/** Heure locale "19:03" a partir d'un ISO. */
export function formatClock(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
