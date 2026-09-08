// TABLEAU DE BORD DE L'ACCUEIL - formatage de l'horloge de tete.
//
// PERIMETRE. Lot 1 (socle visuel) : la seule chose VIVANTE du tableau est
// l'horloge ; le reste (planning, notes, emails) est du placeholder statique.
// Ces trois helpers sont la seule logique du lot, ils sont purs et testes
// (tableau-de-bord.test.mjs). Le formatage de l'heure passe par ici pour que la
// vue reste betement declarative.
//
// Regle 11 : aucun tiret long dans ce qu'on rend. Rien ici n'en produit.

const JOURS = [
  "DIMANCHE",
  "LUNDI",
  "MARDI",
  "MERCREDI",
  "JEUDI",
  "VENDREDI",
  "SAMEDI",
];

/**
 * "MARDI 08.09.2026" a partir d'un instant en millisecondes. Jour de la semaine
 * en capitales (la hierarchie se fait par la casse, pas par la police), date en
 * JJ.MM.AAAA zero-paddee.
 * @param {number} ms
 * @returns {string}
 */
export function formatDateLongue(ms) {
  const d = new Date(ms);
  const jour = JOURS[d.getDay()];
  const jj = String(d.getDate()).padStart(2, "0");
  const mois = String(d.getMonth() + 1).padStart(2, "0");
  const annee = String(d.getFullYear());
  return `${jour} ${jj}.${mois}.${annee}`;
}

/**
 * { hh, mm } zero-paddes, pour une horloge HH:MM. On rend les deux morceaux
 * separement pour que la vue puisse colorer le deux-points sans le reconstruire.
 * @param {number} ms
 * @returns {{ hh: string, mm: string }}
 */
export function formatHeureMinute(ms) {
  const d = new Date(ms);
  return {
    hh: String(d.getHours()).padStart(2, "0"),
    mm: String(d.getMinutes()).padStart(2, "0"),
  };
}

/**
 * "PARIS · UTC+2" : le fuseau REEL de la machine, derive de l'instant. On ne
 * fige pas "UTC+2" en dur car ce serait faux l'hiver (Paris passe a UTC+1) - un
 * ecran qu'on lit le matin ne doit pas mentir sur l'heure. L'offset vient de la
 * machine (chez Matteo : Paris) ; la ville est un libelle de placeholder, la
 * vraie geo viendra avec le branchement Agenda (lot 3).
 * @param {number} ms
 * @param {string} [ville]
 * @returns {string}
 */
export function libelleFuseau(ms, ville = "PARIS") {
  const d = new Date(ms);
  // getTimezoneOffset() rend les minutes a AJOUTER a l'heure locale pour obtenir
  // UTC : signe inverse de l'usage courant. Paris en ete = -120 -> UTC+2.
  const offsetMin = -d.getTimezoneOffset();
  const signe = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const heures = Math.floor(abs / 60);
  const minutes = abs % 60;
  const suffixe = minutes === 0 ? `${heures}` : `${heures}:${String(minutes).padStart(2, "0")}`;
  return `${ville} · UTC${signe}${suffixe}`;
}
