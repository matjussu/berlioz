// Les dates et les heures que la fenêtre écrit, partout de la même façon : « 14:50 »,
// « 29 Dec », « Tue 29 Dec ». Fonctions pures.

const MOIS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const JOURS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const deux = (n: number) => String(n).padStart(2, "0");

/** « 14:50 ». */
export const heureDe = (d: Date): string => `${deux(d.getHours())}:${deux(d.getMinutes())}`;

/** « 29 Dec ». Un mois qui n'existe pas (une date écrite à la main) reste en chiffres. */
export const jourMois = (jour: number, mois: number): string => `${jour} ${MOIS[mois - 1] ?? mois}`;
export const jourDe = (d: Date): string => jourMois(d.getDate(), d.getMonth() + 1);

/** « Tue 29 Dec ». */
export const jourNomme = (d: Date): string => `${JOURS[d.getDay()]} ${jourDe(d)}`;

/** « 10:00-11:00 », « 10:00 » sans fin, « All day », ou rien si le début ne se lit pas. */
export function plage(e: { debut: string | null; fin: string | null; journee: boolean }): string {
  if (e.journee) return "All day";
  const [debut, fin] = [e.debut, e.fin].map((x) => new Date(x ?? ""));
  if (Number.isNaN(debut.getTime())) return "";
  return Number.isNaN(fin.getTime()) ? heureDe(debut) : `${heureDe(debut)}-${heureDe(fin)}`;
}
