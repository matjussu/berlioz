// Les horaires des automatisations. Pur. Reprend les regles du planificateur de l'ancien Berlioz
// (`sidecar/src/schedule.mjs`) : trois formes, 15 minutes au moins, un refus plutot qu'un arrondi
// muet, et une seule echeance rendue quel que soit le nombre d'echeances manquees.
import { ErreurRequete } from "./protocole.mjs";

export const JOURS = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];
const NOMS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
export const MINUTES_MIN = 15;
const HEURE = /^([01]\d|2[0-3]):([0-5]\d)$/;
// `lisible` : ce que lit l'utilisateur quand l'horaire vient de sa phrase et non d'un formulaire.
const refuser = (m, lisible = null) => { throw Object.assign(new ErreurRequete(`horaire : ${m}`), { lisible }); };

// Rend l'horaire reduit a ses champs utiles.
export function controlerHoraire(h) {
  if (h?.type === "interval") {
    if (!Number.isInteger(h.minutes)) refuser("un nombre entier de minutes est attendu");
    if (h.minutes < MINUTES_MIN) {
      refuser(`${h.minutes} minutes, c'est moins que le minimum de ${MINUTES_MIN} minutes`, `Toutes les ${h.minutes} minutes, c'est trop souvent : ${MINUTES_MIN} minutes au moins.`);
    }
    return { type: "interval", minutes: h.minutes };
  }
  if (!["daily", "weekly"].includes(h?.type)) refuser("interval, daily ou weekly attendu");
  if (!HEURE.test(h.heure ?? "")) refuser("une heure est attendue, par exemple 08:30");
  if (h.type === "daily") return { type: "daily", heure: h.heure };
  if (!Array.isArray(h.jours) || !h.jours.length || h.jours.some((j) => !JOURS.includes(j))) refuser(`des jours sont attendus parmi ${JOURS.join(", ")}`);
  return { type: "weekly", jours: [...new Set(h.jours)].sort((a, b) => (JOURS.indexOf(a) + 6) % 7 - (JOURS.indexOf(b) + 6) % 7), heure: h.heure };
}

function echeanceDuJour(h, maintenant, decalage) {
  const [heures, minutes] = h.heure.split(":").map(Number);
  const d = new Date(maintenant);
  d.setDate(d.getDate() + decalage);
  d.setHours(heures, minutes, 0, 0);
  return h.type === "weekly" && !h.jours.includes(JOURS[d.getDay()]) ? null : d.getTime();
}

// La derniere echeance passee depuis `depuis` (exclu), ou null. Temps en millisecondes.
export function echeancePassee(h, depuis, maintenant) {
  if (h.type === "interval") {
    const n = Math.floor((maintenant - depuis) / (h.minutes * 60_000));
    return n >= 1 ? depuis + n * h.minutes * 60_000 : null;
  }
  for (let j = 0; j >= -7; j--) {
    const e = echeanceDuJour(h, maintenant, j);
    if (e !== null && e <= maintenant) return e > depuis ? e : null;
  }
  return null;
}

export function prochaineEcheance(h, depuis, maintenant) {
  if (h.type === "interval") return (echeancePassee(h, depuis, maintenant) ?? depuis) + h.minutes * 60_000;
  for (let j = 0; j <= 7; j++) {
    const e = echeanceDuJour(h, maintenant, j);
    if (e !== null && e > maintenant) return e;
  }
  return null;
}

const enumerer = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} et ${l.at(-1)}` : l[0]);

export function horaireEnClair(h) {
  if (h.type === "interval") {
    return h.minutes % 60 ? `Toutes les ${h.minutes} minutes` : h.minutes === 60 ? "Toutes les heures" : `Toutes les ${h.minutes / 60} heures`;
  }
  const a = `à ${h.heure.replace(":", " h ")}`;
  if (h.jours?.join() === "lun,mar,mer,jeu,ven") return `Du lundi au vendredi ${a}`;
  return h.type === "daily" || h.jours.length === 7 ? `Tous les jours ${a}` : `Chaque ${enumerer(h.jours.map((j) => NOMS[JOURS.indexOf(j)]))} ${a}`;
}
