// Planificateur generalise (schedule.mjs) : vecteurs S1-S6. A SEC, pur.
//
// Generalise le rattrapage du moteur de rituels (engine.mjs:105-124) aux
// automatisations : schedule = interval | daily | weekly. Deux exigences
// distinctes, jamais confondues (remontee Jarvis 20/07, portee ici) :
//   - PAS DE RAFALE : une longue absence produit UN declenchement, pas N ;
//   - PAS DE PERTE : ce declenchement unique couvre TOUTE la periode.
// Le rattrapage-1-fois est structurel : occurrencesManquees peut compter N
// occurrences (pour le DIRE), mais estDue reste un booleen (declenche une
// fois), et le marqueur - pose par l'appelant au SUCCES - fait retomber
// estDue a false. Ici on teste le calcul ; la pose du marqueur est cote
// automations (marqueur = order-done).
//
// Usage : node test-schedule.mjs

import assert from "node:assert/strict";
import {
  occurrencesManquees,
  estDue,
  validerSchedule,
  TICK_FLOOR_MIN,
} from "./src/schedule.mjs";

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};
const T = (iso) => new Date(iso).getTime();
const MIN = 60_000;

// ---------- S1 : INTERVAL - occurrences manquees depuis le dernier succes ----
{
  const schedule = { type: "interval", every_minutes: 30 };
  const dernierSucces = "2026-08-30T10:00:00.000Z";
  const maintenant = T("2026-08-30T12:00:00.000Z"); // +2h => 30,60,90,120 min
  const manquees = occurrencesManquees(schedule, dernierSucces, maintenant);
  check(manquees.length === 4, `S1: 4 occurrences de 30 min sur 2h (${manquees.length})`);
  check(estDue(schedule, dernierSucces, maintenant) === true, "S1: donc l'automatisation est DUE");
}

// ---------- S2 : DAILY - meme semantique que le rattrapage rituel ----------
{
  const schedule = { type: "daily", at: "08:00" };
  const dernierSucces = "2026-08-27T08:00:00.000Z";
  const maintenant = T("2026-08-30T09:00:00.000Z"); // 3 jours manques
  const manquees = occurrencesManquees(schedule, dernierSucces, maintenant);
  check(manquees.length === 3, `S2: 3 occurrences quotidiennes manquees (${manquees.length})`);
  check(estDue(schedule, dernierSucces, maintenant) === true, "S2: due");
}

// ---------- S3 : RATTRAPAGE 1-FOIS - le marqueur au succes fait retomber due -
{
  const schedule = { type: "interval", every_minutes: 30 };
  // apres une diffusion reussie, le marqueur = l'instant present
  const maintenant = T("2026-08-30T12:00:00.000Z");
  const marqueurAuSucces = "2026-08-30T12:00:00.000Z";
  check(
    estDue(schedule, marqueurAuSucces, maintenant) === false,
    "S3: juste apres un succes, plus DUE (pas de rafale)"
  );
  // et rien a rattraper
  check(
    occurrencesManquees(schedule, marqueurAuSucces, maintenant).length === 0,
    "S3: aucune occurrence en attente apres succes"
  );
}

// ---------- S4 : premiere execution - jamais de backlog fantome ----------
{
  const schedule = { type: "interval", every_minutes: 30 };
  const maintenant = T("2026-08-30T12:00:00.000Z");
  // jamais reussi (last_success_at = null) : DUE une fois, mais AUCUNE
  // occurrence "manquee" fabriquee (un backlog fantome ferait croire a une
  // perte qui n'a jamais existe).
  check(estDue(schedule, null, maintenant) === true, "S4: une auto neuve active est due a son 1er tick");
  check(
    occurrencesManquees(schedule, null, maintenant).length === 0,
    "S4: mais AUCUN backlog fantome (jamais reussi != periode perdue)"
  );
}

// ---------- S5 : PLANCHER 15 MIN - refus explicite, jamais un clamp muet ----
{
  check(TICK_FLOOR_MIN === 15, "S5: plancher expose = 15 min");
  let jete = false;
  try {
    validerSchedule({ type: "interval", every_minutes: 5 });
  } catch {
    jete = true;
  }
  check(jete, "S5: un interval sous le plancher est REFUSE (pas clampe en silence)");
  // un interval AU plancher passe
  let okPlancher = true;
  try {
    validerSchedule({ type: "interval", every_minutes: 15 });
  } catch {
    okPlancher = false;
  }
  check(okPlancher, "S5: un interval de 15 min exactement est accepte");
}

// ---------- S6 : type inconnu - refus motive ----------
{
  let jete = false;
  try {
    validerSchedule({ type: "lunaire", at: "08:00" });
  } catch {
    jete = true;
  }
  check(jete, "S6: un type de schedule inconnu est refuse");
}

void assert;
console.log(
  failures === 0 ? "\nSCHEDULE : S1-S6 = PASS" : `\nSCHEDULE : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
