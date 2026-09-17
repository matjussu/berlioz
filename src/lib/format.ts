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

/** Cout en dollars : "0,26 $", "1,2 $", null -> "—" (Lot 4, panneau detail). */
export function formatCout(usd: number | null | undefined): string {
  if (usd == null) return "—";
  const s = usd < 10 ? usd.toFixed(2) : usd.toFixed(1);
  return `${s.replace(".", ",")}${NBSP}$`;
}

/** Duree lisible : "820 ms", "8,2 s", "1 min 20 s", null -> "—" (Lot 4). */
export function formatDuree(ms: number | null | undefined): string {
  if (ms == null) return "—";
  if (ms < 1000) return `${Math.round(ms)}${NBSP}ms`;
  const s = ms / 1000;
  if (s < 60) return `${(s < 10 ? s.toFixed(1) : String(Math.round(s))).replace(".", ",").replace(",0", "")}${NBSP}s`;
  const min = Math.floor(s / 60);
  const reste = Math.round(s % 60);
  return `${min}${NBSP}min${reste ? ` ${reste}${NBSP}s` : ""}`;
}

/** Duree en HORLOGE "m:ss" pour le gros compteur de la zone d'activite (refonte
 *  chat, lot C) : la maquette (EtatsRetenu.dc.html) veut "0:07", pas "7,0 s".
 *  Distincte de formatDuree, qui reste le format des durees fines (outils, cout).
 *  Au-dela de l'heure, "h:mm:ss". null -> "—" (mais l'appelant rend NonMesure
 *  quand le tour n'est pas datable, il ne passe jamais null ici). */
export function formatDureeHorloge(ms: number | null | undefined): string {
  if (ms == null) return "—";
  const total = Math.floor(Math.max(0, ms) / 1000);
  const s = total % 60;
  const min = Math.floor(total / 60);
  if (min < 60) return `${min}:${String(s).padStart(2, "0")}`;
  const h = Math.floor(min / 60);
  return `${h}:${String(min % 60).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// contextRatio (used/window) RETIRE avec la source unique (Lot 3, 25/08) : la
// jauge lit desormais getContextUsage().percentage (calcul cote CLI) directement,
// plus aucun ratio derive cote ecran. formatContext ci-dessus reste : il rend le
// texte "total / window".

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

const JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];

/** Heure de reinitialisation d'un quota : "20h10" si c'est aujourd'hui, sinon
 *  "mar. 08h00" (le jour suffit a situer, la date complete serait du bruit). */
export function formatHeureReset(iso: string | null | undefined, now = maintenant()): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const n = new Date(now);
  const memeJour =
    d.getFullYear() === n.getFullYear() &&
    d.getMonth() === n.getMonth() &&
    d.getDate() === n.getDate();
  return memeJour ? `${hh}h${mm}` : `${JOURS[d.getDay()]} ${hh}h${mm}`;
}
