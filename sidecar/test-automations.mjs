// Automatisations (mission libre -> agents) : vecteurs A1-... Suite A SEC.
//
// Refonte Rituels->automatisations (ordre 2026-08-30-1126). Une automatisation
// est une MISSION LIBRE en francais executee PAR des agents a echeance
// programmee = un DISPATCH D'ORDRE SUR PLANNING (pas un rendu brief/digest).
//
// Store UNIFIE (decision Matteo 30/08) : les automatisations vivent dans le
// MEME store que les rituels brief/digest (rituals.json), discriminees par le
// champ `kind`. Les vecteurs isolent donc explicitement un kind de l'autre.
//
// Usage : node test-automations.mjs
//   Falsification : ROSTER_SABOTAGE=<levier> node test-automations.mjs

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createAutomation,
  listAutomations,
  dueAutomations,
  toggleAutomation,
  deleteAutomation,
  runAutomation,
  onOrderDone,
  getAutomation,
  dispatchMission,
} from "./src/rituals/automations.mjs";
import { createRitual, readRituals } from "./src/rituals/engine.mjs";

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-automations-"));
let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

void assert; // reserve pour les vecteurs a venir

// ---------- A1 : une automatisation est INACTIVE par defaut ----------
// L'automatisme se DEMANDE, il ne s'obtient jamais par omission. Meme
// garantie que R7 cote rituels, portee au nouveau kind.
// Levier de falsification : automation-actif-par-omission.
{
  createAutomation(WS, {
    slug: "news-tech",
    mission: "resume les news tech",
    agents: ["jarvis"],
    schedule: { type: "interval", every_minutes: 30 },
  });
  const a = listAutomations(WS).find((x) => x.slug === "news-tech");
  check(a !== undefined, "A1: l'automatisation est bien creee");
  check(a?.kind === "mission", "A1: discriminant kind=mission");
  check(
    a?.actif === false,
    "A1: INACTIVE par defaut - l'automatisme se demande, jamais par omission"
  );
  // store UNIFIE : elle vit dans rituals.json, aux cotes des brief/digest
  const brut = readRituals(WS).rituals.find((x) => x.slug === "news-tech");
  check(brut !== undefined, "A1: stockee dans le store unifie (rituals.json)");
}

const T = (iso) => new Date(iso).getTime();

// ---------- A2 : le plancher 15 min est refuse DES LA CREATION ----------
// La validation du schedule (schedule.mjs) est cablee dans createAutomation :
// une auto sous le plancher ne peut meme pas etre creee.
{
  let jete = false;
  try {
    createAutomation(WS, {
      slug: "trop-rapide",
      mission: "spam",
      agents: ["jarvis"],
      schedule: { type: "interval", every_minutes: 5 },
    });
  } catch {
    jete = true;
  }
  check(jete, "A2: une auto sous le plancher 15 min est refusee a la creation");
  check(
    !listAutomations(WS).some((x) => x.slug === "trop-rapide"),
    "A2: et rien n'est ecrit dans le store"
  );
}

// ---------- A3 : une auto INACTIVE n'est JAMAIS due ----------
// Meme garantie que R7 : l'automatisme se demande. Une auto due mais inactive
// ne part pas.
{
  createAutomation(WS, {
    slug: "veille",
    mission: "veille tech",
    agents: ["jarvis"],
    schedule: { type: "daily", at: "08:00" },
    // pas de actif:true -> INACTIVE
  });
  const maintenant = T("2026-08-30T09:00:00.000Z"); // l'heure est passee
  check(
    !dueAutomations(WS, maintenant).includes("veille"),
    "A3: une auto INACTIVE n'est jamais due, meme l'heure passee"
  );
}

// ---------- A4 : allumer rend l'auto due, eteindre la retire ----------
{
  toggleAutomation(WS, "veille", true);
  const maintenant = T("2026-08-30T09:00:00.000Z");
  check(
    dueAutomations(WS, maintenant).includes("veille"),
    "A4: une fois ACTIVE, l'auto due se declenche"
  );
  toggleAutomation(WS, "veille", false);
  check(
    !dueAutomations(WS, maintenant).includes("veille"),
    "A4: eteinte, elle ne part plus"
  );
}

// ---------- A5 : supprimer une auto ne touche PAS un rituel voisin ----------
// Store UNIFIE : les deux kinds cohabitent. La suppression d'un kind est
// isolee de l'autre (tradeoff assume du store unique).
{
  createRitual(WS, { slug: "digest-projet", kind: "digest", project: "roster" });
  createAutomation(WS, {
    slug: "resume-news",
    mission: "resume les news",
    agents: ["jarvis"],
    schedule: { type: "interval", every_minutes: 30 },
  });
  deleteAutomation(WS, "resume-news");
  check(
    !listAutomations(WS).some((x) => x.slug === "resume-news"),
    "A5: l'automatisation supprimee a disparu"
  );
  const rituelIntact = readRituals(WS).rituals.find((x) => x.slug === "digest-projet");
  check(
    rituelIntact !== undefined && rituelIntact.kind === "digest",
    "A5: le rituel brief/digest voisin est INTACT (isolation des kinds)"
  );
}

// ---------- A6 : le marqueur avance UNIQUEMENT quand tous les order-done ----
// arrivent. Marqueur = order-done (decision Matteo). Un dispatch, deux agents,
// deux order-done attendus : le marqueur ne bouge qu'au second.
{
  createAutomation(WS, {
    slug: "brief-2agents",
    mission: "fais le point",
    agents: ["jarvis", "claudette"],
    schedule: { type: "interval", every_minutes: 30 },
  });
  toggleAutomation(WS, "brief-2agents", true);
  const dispatch = async () => ({ ok: true, order_ids: ["ord-a", "ord-b"] });
  const r = await runAutomation(WS, "brief-2agents", {
    dispatch,
    maintenant: T("2026-08-30T12:00:00.000Z"),
    manuel: true,
  });
  check(r.marqueur_avance === false, "A6: le marqueur N'AVANCE PAS au dispatch");
  check(
    getAutomation(WS, "brief-2agents").last_success_at === null,
    "A6: marqueur vierge tant qu'aucun order-done"
  );
  onOrderDone(WS, "ord-a");
  check(
    getAutomation(WS, "brief-2agents").last_success_at === null,
    "A6: UN seul order-done ne suffit pas (2 agents attendus)"
  );
  onOrderDone(WS, "ord-b");
  check(
    getAutomation(WS, "brief-2agents").last_success_at !== null,
    "A6: tous les order-done recus -> le marqueur avance"
  );
  check(
    getAutomation(WS, "brief-2agents").en_vol.length === 0,
    "A6: l'occurrence quitte le vol au succes"
  );
}

// ---------- A7 : NO-LOSS - sans order-done, la periode n'est pas perdue ----
// Levier de falsification : automation-marqueur-au-dispatch (le marqueur
// avance au dispatch -> une mission non livree est comptee reussie -> ce
// vecteur rougit).
{
  createAutomation(WS, {
    slug: "sans-retour",
    mission: "mission qui ne repond pas",
    agents: ["jarvis"],
    schedule: { type: "interval", every_minutes: 30 },
  });
  toggleAutomation(WS, "sans-retour", true);
  await runAutomation(WS, "sans-retour", {
    dispatch: async () => ({ ok: true, order_ids: ["ord-perdu"] }),
    maintenant: T("2026-08-30T12:00:00.000Z"),
    manuel: true,
  });
  // AUCUN order-done n'arrive
  check(
    getAutomation(WS, "sans-retour").last_success_at === null,
    "A7: sans order-done le marqueur reste en place (la periode sera rejouee, no-loss)"
  );
}

// ---------- A8 : NO-RAFALE - une occurrence en vol bloque le redeclenchement -
// Levier de falsification : automation-redispatch-en-vol (l'occurrence en vol
// n'empeche plus le redeclenchement -> rafale -> ce vecteur rougit).
{
  createAutomation(WS, {
    slug: "lente",
    mission: "tache lente",
    agents: ["jarvis"],
    schedule: { type: "interval", every_minutes: 30 },
  });
  toggleAutomation(WS, "lente", true);
  await runAutomation(WS, "lente", {
    dispatch: async () => ({ ok: true, order_ids: ["ord-lent"] }),
    maintenant: T("2026-08-30T12:00:00.000Z"),
    manuel: true,
  });
  // 1h plus tard : le schedule la rendrait due, MAIS l'occurrence est en vol
  const plusTard = T("2026-08-30T13:00:00.000Z");
  check(
    !dueAutomations(WS, plusTard).includes("lente"),
    "A8: en vol (order-done en attente) -> PAS re-due, pas de rafale d'ordres"
  );
  // apres l'order-done, le vol se vide et le marqueur avance (a 12:00). Juste
  // apres le succes (avant la prochaine echeance de 30 min), l'auto n'est plus
  // due : elle ne re-part pas immediatement.
  onOrderDone(WS, "ord-lent");
  const justeApres = T("2026-08-30T12:15:00.000Z"); // < 12:30, prochaine occurrence
  check(
    !dueAutomations(WS, justeApres).includes("lente"),
    "A8: juste apres le succes, pas de redeclenchement immediat"
  );
  // et a la prochaine echeance reelle (30 min plus tard), elle redevient due :
  // c'est un cycle normal, pas une rafale.
  const prochaineEcheance = T("2026-08-30T12:45:00.000Z"); // > 12:30
  check(
    dueAutomations(WS, prochaineEcheance).includes("lente"),
    "A8: a la prochaine echeance, elle redevient due (cycle normal)"
  );
}

// ---------- A9 : REVEIL (Opt2) - une cible ARRETEE est demarree avant dispatch
// Logique pure et injectable (dispatchMission). Le supervisor y branche le vrai
// startAgent (= bouton demarrer, hors D2) et order.dispatch. Levier de
// falsification : automation-skip-startagent (saute le demarrage -> l'agent
// arrete reste eteint -> ce vecteur rougit).
{
  const demarres = [];
  const ordres = [];
  const r = await dispatchMission(
    { agents: ["dort", "vivant"], mission: "m", project: "p" },
    {
      estArrete: (a) => a === "dort", // seul "dort" est arrete
      demarrer: (a) => demarres.push(a),
      dispatchOrder: (a) => {
        const id = `ord-${a}`;
        ordres.push(id);
        return id;
      },
    }
  );
  check(demarres.includes("dort"), "A9: la cible ARRETEE est demarree avant dispatch (Opt2)");
  check(!demarres.includes("vivant"), "A9: une cible vivante n'est PAS re-demarree");
  check(r.order_ids.length === 2, "A9: un ordre par agent, quel que soit son etat");
}

// ---------- A10 : la liste enrichit chaque auto d'une PROCHAINE derivee ------
// Source unique = prochaineOccurrence (schedule.mjs). Pour l'indicateur
// dernière/prochaine de l'UI GERER.
{
  createAutomation(WS, {
    slug: "prochaine-test",
    mission: "m",
    agents: ["jarvis"],
    schedule: { type: "interval", every_minutes: 30 },
  });
  toggleAutomation(WS, "prochaine-test", true);
  // jamais reussi (last_success null) -> prochaine = maintenant + 30 min
  const maintenant = T("2026-08-30T12:00:00.000Z");
  const a = listAutomations(WS, maintenant).find((x) => x.slug === "prochaine-test");
  check(a.prochaine != null, "A10: la liste rend une prochaine execution derivee");
  check(
    new Date(a.prochaine).getTime() === T("2026-08-30T12:30:00.000Z"),
    "A10: prochaine coherente avec le schedule (interval 30 min)"
  );
  // la prochaine est DERIVEE, jamais persistee dans le store
  const brut = readRituals(WS).rituals.find((x) => x.slug === "prochaine-test");
  check(brut.prochaine === undefined, "A10: le store ne porte PAS la prochaine (derivee a la lecture)");
}

fs.rmSync(WS, { recursive: true, force: true });
console.log(
  failures === 0
    ? "\nAUTOMATISATIONS : A1-A10 = PASS"
    : `\nAUTOMATISATIONS : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
