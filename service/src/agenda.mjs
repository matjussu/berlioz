// L'agenda : un calendrier ICS lu a son adresse privee. L'adresse est un secret : aucun message
// d'erreur ne la cite.
import ICAL from "ical.js";
import { heure } from "./fichiers.mjs";
import { ErreurRequete } from "./protocole.mjs";

const TAILLE_MAX = 30 << 20;
const OCCURRENCES_MAX = 20_000;
export const local = (hote) => ["localhost", "127.0.0.1", "[::1]", "::1"].includes(hote);

export function adresseCalendrier(brute) {
  let url;
  try { url = new URL(brute.trim().replace(/^webcals?:/i, "https:")); } catch { throw new ErreurRequete("This isn't a web address. Copy the address of your calendar again. It starts with https://."); }
  // L'adresse vaut un mot de passe : elle ne voyage pas en clair.
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local(url.hostname))) throw new ErreurRequete("The calendar address must start with https://, because whoever reads it can read your calendar.");
  return url.href;
}

export async function telechargerCalendrier(adresse) {
  let r;
  try {
    r = await fetch(adresse, { signal: AbortSignal.timeout(20_000), headers: { accept: "text/calendar" } });
  } catch (e) {
    throw new ErreurRequete(e.name === "TimeoutError" ? "The calendar isn't answering right now (it took too long). Try again in a few minutes." : `The calendar isn't answering right now (${e.cause?.code ?? "network"}). Try again in a few minutes.`);
  }
  // Une panne du serveur ne dit rien de l'adresse : seul un refus demande de la reprendre.
  if (!r.ok) {
    throw new ErreurRequete([401, 403, 404, 410].includes(r.status) ? `The calendar server refused this address (error ${r.status}). Copy it again from your calendar.`
      : `The calendar isn't answering right now (error ${r.status}). Try again in a few minutes.`);
  }
  if (Number(r.headers.get("content-length")) > TAILLE_MAX) throw new ErreurRequete("This calendar is too big for Berlioz. Choose another one.");
  let texte;
  try { texte = await r.text(); } catch { throw new ErreurRequete("The connection dropped while reading the calendar. Try again."); }
  if (!/^\uFEFF?\s*BEGIN:VCALENDAR/i.test(texte)) throw new ErreurRequete("This address doesn't lead to a calendar. Copy the one your calendar gives in iCal (ICS) format.");
  evenementsDuJour(texte);
  return texte;
}

// Les evenements qui touchent le jour de `quand`, dans le fuseau de la machine.
export function evenementsDuJour(texte, quand = new Date()) {
  const matin = new Date(quand.getFullYear(), quand.getMonth(), quand.getDate());
  const soir = new Date(quand.getFullYear(), quand.getMonth(), quand.getDate() + 1);
  let calendrier;
  try { calendrier = new ICAL.Component(ICAL.parse(texte)); } catch { throw new ErreurRequete("Berlioz can't read this calendar: it is damaged. Choose another one."); }
  const trouves = [];
  const garder = (ev, debut, fin) => {
    const [d, f] = [debut.toJSDate(), fin.toJSDate()];
    if (d >= soir || !(f > matin || d >= matin)) return;
    if (ev.component.getFirstPropertyValue("status") === "CANCELLED") return;
    trouves.push({ debut: heure(d), fin: heure(f), titre: ev.summary || "(no title)", lieu: ev.location || null, journee: debut.isDate });
  };

  // Une occurrence deplacee est un evenement a part, relie a sa serie par le meme identifiant.
  const series = [];
  const deplacees = new Map();
  for (const c of calendrier.getAllSubcomponents("vevent")) {
    if (!c.hasProperty("recurrence-id")) { series.push(c); continue; }
    const uid = c.getFirstPropertyValue("uid");
    deplacees.set(uid, [...(deplacees.get(uid) ?? []), c]);
  }
  const lire = (f) => { try { f(); } catch { /* un evenement mal forme n'efface pas les autres */ } };
  for (const c of series) lire(() => {
    const ev = new ICAL.Event(c, { exceptions: deplacees.get(c.getFirstPropertyValue("uid")) ?? [] });
    if (!ev.isRecurring()) return garder(ev, ev.startDate, ev.endDate);
    const suite = ev.iterator();
    for (let n = 0, o; n < OCCURRENCES_MAX && (o = suite.next()); n++) {
      if (o.toJSDate() >= soir) break;
      if (o.toString() in ev.exceptions || o.convertToZone(ICAL.Timezone.utcTimezone).toString() in ev.exceptions) continue;
      const { item, startDate, endDate } = ev.getOccurrenceDetails(o);
      garder(item, startDate, endDate);
    }
  });
  for (const c of [...deplacees.values()].flat()) lire(() => { const ev = new ICAL.Event(c, { exceptions: [] }); garder(ev, ev.startDate, ev.endDate); });
  return trouves.sort((a, b) => b.journee - a.journee || Date.parse(a.debut) - Date.parse(b.debut));
}
