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
 * Le fuseau IANA du poste ("Europe/Paris"), tel que le moteur JS le connait :
 * celui du systeme, en WebView2 comme en navigateur. `undefined` si
 * l'environnement ne le dit pas.
 * @returns {string | undefined}
 */
export function fuseauDuPoste() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/**
 * La ville d'un fuseau IANA, en capitales : "Europe/Paris" -> "PARIS",
 * "America/Argentina/Buenos_Aires" -> "BUENOS AIRES". `null` pour un fuseau sans
 * ville ("UTC", "Etc/GMT+3") ou absent : on ne fabrique pas de ville.
 * @param {string | undefined} fuseau
 * @returns {string | null}
 */
export function villeDuFuseau(fuseau) {
  if (!fuseau || !fuseau.includes("/") || fuseau.startsWith("Etc/")) return null;
  return fuseau.split("/").at(-1).replace(/_/g, " ").toUpperCase();
}

/** Decalage de la MACHINE, en repli quand Intl ne sait pas lire le fuseau. */
function decalageMachine(ms) {
  // getTimezoneOffset() rend les minutes a AJOUTER a l'heure locale pour obtenir
  // UTC : signe inverse de l'usage courant. Paris en ete = -120 -> UTC+2.
  const offsetMin = -new Date(ms).getTimezoneOffset();
  const signe = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const heures = Math.floor(abs / 60);
  const minutes = abs % 60;
  return `${signe}${minutes === 0 ? heures : `${heures}:${String(minutes).padStart(2, "0")}`}`;
}

/**
 * Le decalage d'un fuseau a un instant donne : "+2", "-3", "+5:30", "+0". Il
 * est calcule par Intl POUR CE FUSEAU, ete comme hiver : la ville et le
 * decalage viennent de la meme source, et ne peuvent plus se contredire.
 * @param {number} ms
 * @param {string | undefined} fuseau
 * @returns {string}
 */
export function decalageDuFuseau(ms, fuseau) {
  const parties = new Intl.DateTimeFormat("en-US", {
    timeZone: fuseau,
    timeZoneName: "shortOffset",
  }).formatToParts(new Date(ms));
  const nom = parties.find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  return nom.match(/^GMT([+-]\d{1,2}(?::\d{2})?)$/)?.[1] ?? "+0";
}

/**
 * "PARIS · UTC+2" : le fuseau REEL du poste. On ne fige ni "UTC+2" (faux
 * l'hiver, Paris passe a UTC+1) ni "PARIS" : la ville etait un libelle en dur
 * jusqu'au lot 1a de la refonte V7, ce qui aurait fait mentir l'ecran sur un
 * poste regle ailleurs. Un fuseau sans ville rend le decalage seul.
 * @param {number} ms
 * @param {string} [fuseau] fuseau IANA ; celui du poste par defaut
 * @returns {string}
 */
export function libelleFuseau(ms, fuseau = fuseauDuPoste()) {
  let decalage;
  try {
    decalage = decalageDuFuseau(ms, fuseau);
  } catch {
    // Fuseau illisible pour Intl : le decalage de la machine plutot que rien.
    decalage = decalageMachine(ms);
  }
  const ville = villeDuFuseau(fuseau);
  return ville ? `${ville} · UTC${decalage}` : `UTC${decalage}`;
}

const HHMM = (ms) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/**
 * Ou en est un evenement de l'agenda a un instant donne. La vue le recalcule a
 * la minute, depuis l'horloge epinglable.
 *   journee      evenement sur toute la journee : ni barre, ni "en cours"
 *   a-venir      pas encore commence
 *   en-cours     commence et pas fini
 *   passe        fini ; un evenement SANS fin est passe des qu'il commence
 *   indetermine  debut illisible : on ne devine pas
 * @param {{ debut: string | null, fin: string | null, tout_le_jour: boolean }} e
 * @param {number} ms
 * @returns {"journee" | "a-venir" | "en-cours" | "passe" | "indetermine"}
 */
export function statutCreneau(e, ms) {
  if (e.tout_le_jour) return "journee";
  const debut = e.debut ? Date.parse(e.debut) : NaN;
  if (Number.isNaN(debut)) return "indetermine";
  if (ms < debut) return "a-venir";
  const fin = e.fin ? Date.parse(e.fin) : NaN;
  if (!Number.isNaN(fin) && ms < fin) return "en-cours";
  return "passe";
}

/**
 * La plage lisible d'un evenement : "10:00-11:00", "10:00" sans fin,
 * "Journee" sur toute la journee, "" si le debut est illisible. Un tiret
 * simple et pas le demi-cadratin de la maquette (regle 11).
 * @param {{ debut: string | null, fin: string | null, tout_le_jour: boolean }} e
 * @returns {string}
 */
export function plageCreneau(e) {
  if (e.tout_le_jour) return "Journée";
  const debut = e.debut ? Date.parse(e.debut) : NaN;
  if (Number.isNaN(debut)) return "";
  const fin = e.fin ? Date.parse(e.fin) : NaN;
  return Number.isNaN(fin) ? HHMM(debut) : `${HHMM(debut)}-${HHMM(fin)}`;
}
