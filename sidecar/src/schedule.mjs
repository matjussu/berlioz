// Planificateur generalise des automatisations. PUR (aucun IO, aucun LLM).
//
// Generalise le rattrapage du moteur de rituels (engine.mjs:105-124) a trois
// formes de programmation : interval | daily | weekly. La logique quotidienne
// est celle, deja prouvee, de missedOccurrences ; interval et weekly la
// prolongent sans la reecrire.
//
// DEUX EXIGENCES DISTINCTES (remontee Jarvis 20/07, portee ici) :
//   - PAS DE RAFALE : `estDue` est un BOOLEEN. Une longue absence declenche
//     UNE fois, pas N. Le rattrapage-1-fois est structurel : l'appelant
//     dispatche une fois quand `estDue`, quel que soit le nombre d'occurrences
//     manquees, et pose le marqueur au SUCCES (marqueur = order-done cote
//     automations) - ce qui fait retomber `estDue` a false.
//   - PAS DE PERTE : `occurrencesManquees` COMPTE les occurrences ratees (pour
//     les DIRE, "en retard : N"), et le contenu de l'unique execution couvre
//     toute la periode depuis le marqueur.
//
// Un backlog FANTOME est interdit : jamais reussi (last_success_at = null)
// n'est PAS une periode perdue, donc `occurrencesManquees` rend [] dans ce
// cas - il n'invente aucune occurrence a rattraper.

// Plancher de granularite (decision Matteo 30/08) : une automatisation ne peut
// pas tourner plus vite que ce plancher. Refus EXPLICITE sous le plancher,
// jamais un clamp muet - un clamp silencieux ferait tourner l'auto a une
// cadence que l'utilisateur n'a pas demandee sans le lui dire.
export const TICK_FLOOR_MIN = 15;

const RE_HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MAX_ITER = 2000; // borne dure : jamais de boucle non bornee sur une date

/** Valide un schedule. Refus motive, jamais silencieux. */
export function validerSchedule(schedule) {
  if (!schedule || typeof schedule !== "object")
    throw new Error("schedule manquant");
  const { type } = schedule;
  if (type === "interval") {
    const m = schedule.every_minutes;
    if (!Number.isInteger(m))
      throw new Error("interval: every_minutes doit etre un entier de minutes");
    if (m < TICK_FLOOR_MIN)
      throw new Error(
        `interval: ${m} min est sous le plancher de ${TICK_FLOOR_MIN} min (refuse, jamais clampe en silence)`
      );
    return true;
  }
  if (type === "daily") {
    if (!RE_HHMM.test(schedule.at ?? ""))
      throw new Error(`daily: heure invalide (attendu HH:MM) : ${schedule.at}`);
    return true;
  }
  if (type === "weekly") {
    if (!RE_HHMM.test(schedule.at ?? ""))
      throw new Error(`weekly: heure invalide (attendu HH:MM) : ${schedule.at}`);
    const days = schedule.days;
    if (!Array.isArray(days) || !days.length || days.some((d) => !Number.isInteger(d) || d < 0 || d > 6))
      throw new Error("weekly: days doit etre un tableau non vide d'entiers 0..6 (dim..sam)");
    return true;
  }
  throw new Error(`type de schedule inconnu: ${type}`);
}

function hhmm(at) {
  const [, hh, mm] = RE_HHMM.exec(at);
  return [Number(hh), Number(mm)];
}

/**
 * Occurrences programmees MANQUEES depuis le dernier succes (bornes exclusive
 * a gauche sur le marqueur, inclusive a droite sur maintenant). Rend [] si
 * jamais reussi : un backlog fantome ferait croire a une perte inexistante.
 */
export function occurrencesManquees(schedule, lastSuccessAt, maintenant) {
  if (!lastSuccessAt) return [];
  const depuis = new Date(lastSuccessAt).getTime();
  if (!Number.isFinite(depuis)) return [];

  if (schedule.type === "interval") {
    const step = schedule.every_minutes * 60_000;
    const out = [];
    for (let t = depuis + step; t <= maintenant && out.length < MAX_ITER; t += step) {
      out.push(new Date(t).toISOString());
    }
    return out;
  }

  if (schedule.type === "daily" || schedule.type === "weekly") {
    const [hh, mm] = hhmm(schedule.at);
    const days = schedule.type === "weekly" ? new Set(schedule.days) : null;
    const out = [];
    const curseur = new Date(depuis);
    curseur.setSeconds(0, 0);
    for (let i = 0; i < 400 && out.length < MAX_ITER; i++) {
      curseur.setDate(curseur.getDate() + (i === 0 ? 0 : 1));
      const occ = new Date(curseur);
      occ.setHours(hh, mm, 0, 0);
      if (occ.getTime() <= depuis) continue;
      if (occ.getTime() > maintenant) break;
      if (days && !days.has(occ.getDay())) continue;
      out.push(occ.toISOString());
    }
    return out;
  }

  return [];
}

/**
 * L'automatisation doit-elle se declencher maintenant ? BOOLEEN (pas de
 * rafale). Jamais reussi : due des la premiere echeance passee (ou tout de
 * suite pour un interval, qui n'a pas d'ancre horaire). Sinon : due s'il
 * existe au moins une occurrence manquee.
 */
export function estDue(schedule, lastSuccessAt, maintenant) {
  if (lastSuccessAt == null) {
    if (schedule.type === "interval") return true;
    if (schedule.type === "daily" || schedule.type === "weekly") {
      const [hh, mm] = hhmm(schedule.at);
      const days = schedule.type === "weekly" ? new Set(schedule.days) : null;
      for (let d = 0; d < 8; d++) {
        const c = new Date(maintenant);
        c.setDate(c.getDate() - d);
        c.setHours(hh, mm, 0, 0);
        if (c.getTime() <= maintenant && (!days || days.has(c.getDay()))) return true;
      }
      return false;
    }
    return false;
  }
  return occurrencesManquees(schedule, lastSuccessAt, maintenant).length > 0;
}

/** Prochaine occurrence a venir (pour l'affichage next_run). null si indeterminee. */
export function prochaineOccurrence(schedule, lastSuccessAt, maintenant) {
  if (schedule.type === "interval") {
    const step = schedule.every_minutes * 60_000;
    const base = lastSuccessAt ? new Date(lastSuccessAt).getTime() : maintenant;
    let t = base + step;
    while (t <= maintenant) t += step;
    return new Date(t).toISOString();
  }
  if (schedule.type === "daily" || schedule.type === "weekly") {
    const [hh, mm] = hhmm(schedule.at);
    const days = schedule.type === "weekly" ? new Set(schedule.days) : null;
    const curseur = new Date(maintenant);
    for (let i = 0; i < 400; i++) {
      const occ = new Date(curseur);
      occ.setDate(occ.getDate() + i);
      occ.setHours(hh, mm, 0, 0);
      if (occ.getTime() > maintenant && (!days || days.has(occ.getDay()))) return occ.toISOString();
    }
    return null;
  }
  return null;
}
