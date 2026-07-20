// Relance apres approbation tardive (A) et reparation automatique (B).
// Vecteurs RR1-RR8, suite A SEC.
// Usage : node test-relance-reparation.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import {
  captureContext,
  contextDiff,
  evaluateReplay,
  REPLAY_STATES,
  DELAI_SIGNALEMENT_MS,
} from "./src/approval/replay.mjs";
import {
  RepairTracker,
  classifierPanne,
  delaiAvantTentative,
  MAX_TENTATIVES,
} from "./src/health/repair.mjs";

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

const REPO = fs.mkdtempSync(path.join(os.tmpdir(), "roster-rr-"));
execFileSync("git", ["init", "-q", REPO]);
execFileSync("git", ["-C", REPO, "config", "user.email", "t@t.t"]);
execFileSync("git", ["-C", REPO, "config", "user.name", "T"]);
fs.writeFileSync(path.join(REPO, "a.txt"), "un\n");
execFileSync("git", ["-C", REPO, "add", "."]);
execFileSync("git", ["-C", REPO, "commit", "-q", "-m", "init"]);

const T0 = new Date("2026-07-20T10:00:00.000Z").getTime();

// ===================== PARTIE A : RELANCE =====================

// ---------- RR1 : relance manuelle nominale ----------
{
  const ctx = captureContext({ cwd: REPO, sessionId: "s1", maintenant: T0 });
  const entry = {
    approval_id: "a1",
    command: "npm run deploy",
    context_at_request: ctx,
    auto_replay: false,
  };
  const maintenant = captureContext({ cwd: REPO, sessionId: "s1", maintenant: T0 + 60_000 });
  const r = evaluateReplay({ entry, contexteActuel: maintenant, origine: "manuelle" });
  check(r.autorise === true, "RR1: relance manuelle autorisee, contexte identique");
  check(r.state === REPLAY_STATES.RELANCE_OK, "RR1: etat relance-effectuee");
}

// ---------- RR2 : l'automatique NON DEMANDEE est refusee ----------
{
  const ctx = captureContext({ cwd: REPO, sessionId: "s1", maintenant: T0 });
  const maintenant = captureContext({ cwd: REPO, sessionId: "s1", maintenant: T0 + 60_000 });

  // auto_replay absent : l'omission vaut REFUS
  const sansDrapeau = { approval_id: "a2", context_at_request: ctx };
  const r1 = evaluateReplay({ entry: sansDrapeau, contexteActuel: maintenant, origine: "automatique" });
  check(r1.autorise === false, "RR2: sans drapeau, la relance auto est REFUSEE");
  check(
    r1.state === REPLAY_STATES.RELANCE_REFUSEE_NON_DEMANDEE,
    "RR2: motif = non demandee"
  );
  // false explicite : refus aussi
  const r2 = evaluateReplay({
    entry: { ...sansDrapeau, auto_replay: false },
    contexteActuel: maintenant,
    origine: "automatique",
  });
  check(r2.autorise === false, "RR2: auto_replay=false refuse egalement");
  // demandee explicitement : autorisee
  const r3 = evaluateReplay({
    entry: { ...sansDrapeau, auto_replay: true },
    contexteActuel: maintenant,
    origine: "automatique",
  });
  check(r3.autorise === true, "RR2: l'automatisme se DEMANDE, et alors il fonctionne");
  // ... mais la meme action reste relançable a la main
  const r4 = evaluateReplay({ entry: sansDrapeau, contexteActuel: maintenant, origine: "manuelle" });
  check(r4.autorise === true, "RR2: refus de l'auto n'empeche pas la relance MANUELLE");
}

// ---------- RR3 : contexte change -> signalement, pas de rejeu ----------
{
  const ctx = captureContext({ cwd: REPO, sessionId: "s1", maintenant: T0 });
  const entry = { approval_id: "a3", context_at_request: ctx, auto_replay: true };

  // branche differente
  execFileSync("git", ["-C", REPO, "checkout", "-q", "-b", "autre-branche"]);
  const apresBranche = captureContext({ cwd: REPO, sessionId: "s1", maintenant: T0 + 60_000 });
  const rb = evaluateReplay({ entry, contexteActuel: apresBranche, origine: "automatique" });
  check(rb.autorise === false, "RR3: branche differente -> PAS de rejeu");
  check(
    rb.state === REPLAY_STATES.RELANCE_REFUSEE_CONTEXTE,
    "RR3: etat refus-contexte"
  );
  check(/branch/.test(rb.raison), "RR3: la raison NOMME ce qui a change");
  execFileSync("git", ["-C", REPO, "checkout", "-q", "-"]);

  // agent redemarre (session differente)
  const apresSession = captureContext({ cwd: REPO, sessionId: "s2", maintenant: T0 + 60_000 });
  const rs = evaluateReplay({ entry, contexteActuel: apresSession, origine: "automatique" });
  check(rs.autorise === false, "RR3: session differente -> PAS de rejeu");
  check(/session_id/.test(rs.raison), "RR3: le changement de session est nomme");

  // arbre devenu sale
  fs.writeFileSync(path.join(REPO, "b.txt"), "sale\n");
  const apresSale = captureContext({ cwd: REPO, sessionId: "s1", maintenant: T0 + 60_000 });
  const rd = evaluateReplay({ entry, contexteActuel: apresSale, origine: "automatique" });
  check(rd.autorise === false, "RR3: arbre devenu sale -> PAS de rejeu");
  fs.unlinkSync(path.join(REPO, "b.txt"));
}

// ---------- RR4 : le TEMPS ECOULE est un critere a lui seul ----------
{
  const ctx = captureContext({ cwd: REPO, sessionId: "s1", maintenant: T0 });
  const entry = { approval_id: "a4", context_at_request: ctx, auto_replay: true };
  // tout est identique SAUF le temps : 3 jours plus tard
  const troisJours = captureContext({
    cwd: REPO,
    sessionId: "s1",
    maintenant: T0 + 3 * 24 * 3600_000,
  });
  const r = evaluateReplay({ entry, contexteActuel: troisJours, origine: "automatique" });
  check(
    r.autorise === false,
    "RR4: approbation vieille de 3 jours -> signalement, meme si tout le reste est identique"
  );
  check(/ecoulees/.test(r.raison), "RR4: le temps ecoule est la raison donnee");
  check(DELAI_SIGNALEMENT_MS > 0, "RR4: le seuil est configurable");
}

// ---------- RR5 : contexte NON CAPTURABLE -> repli sur le comportement sur ----------
{
  const entry = { approval_id: "a5", context_at_request: null, auto_replay: true };
  const maintenant = captureContext({ cwd: REPO, sessionId: "s1", maintenant: T0 });
  const r = evaluateReplay({ entry, contexteActuel: maintenant, origine: "automatique" });
  check(
    r.autorise === false,
    "RR5: contexte non capture -> REFUS (on ne rejoue pas a l'aveugle)"
  );
  check(
    /impossible de verifier/.test(r.raison),
    "RR5: 'je ne peux pas savoir' n'est PAS traite comme 'rien n'a change'"
  );
}

// ===================== PARTIE B : REPARATION =====================

// ---------- RR6 : redemarrage nominal ----------
{
  const evts = [];
  const tracker = new RepairTracker((e, p) => evts.push({ e, p }));
  const r = await tracker.tenter("agent:dev", "agent-mort", async () => ({ ok: true }));
  check(r.ok === true, "RR6: reparation reussie");
  check(evts.some((x) => x.e === "repair.tentative"), "RR6: la tentative est VISIBLE");
  check(evts.some((x) => x.e === "repair.succes"), "RR6: le succes est visible");
  const rapport = tracker.rapport();
  check(rapport[0].reparations === 1, "RR6: l'historique retient la reparation");
}

// ---------- RR7 : bornes strictes, ARRET DEFINITIF ----------
{
  const evts = [];
  const tracker = new RepairTracker((e, p) => evts.push({ e, p }));
  let appels = 0;
  const action = async () => {
    appels++;
    return { ok: false, error: "toujours mort" };
  };
  for (let i = 0; i < 10; i++) {
    await tracker.tenter("agent:zombie", "agent-mort", action);
  }
  check(
    appels === MAX_TENTATIVES,
    `RR7: exactement ${MAX_TENTATIVES} tentatives, pas de boucle infinie (obtenu ${appels})`
  );
  const abandon = evts.find((x) => x.e === "repair.abandon");
  check(Boolean(abandon), "RR7: l'abandon est ANNONCE");
  check(/ARRET DEFINITIF/.test(abandon.p.message), "RR7: arret definitif, pas une pause");
  check(
    /intervention est necessaire/.test(abandon.p.message),
    "RR7: le message dit ce qu'il faut faire"
  );
  check(
    tracker.rapport()[0].abandonne === true,
    "RR7: l'etat abandonne est durable et visible dans le rapport"
  );
  // delai croissant
  check(
    delaiAvantTentative(3) > delaiAvantTentative(1),
    "RR7: le delai entre tentatives croit"
  );
}

// ---------- RR8 : ce qui releve d'une decision humaine n'est PAS retente ----------
{
  const evts = [];
  const tracker = new RepairTracker((e, p) => evts.push({ e, p }));
  let appels = 0;
  const action = async () => {
    appels++;
    return { ok: true };
  };
  for (const kind of ["quota-epuise", "token-invalide", "permission-manquante", "auth-expiree"]) {
    const r = await tracker.tenter("canal:tg", kind, action);
    check(r.tente === false, `RR8: ${kind} n'est PAS retente`);
    check(r.signale === true, `RR8: ${kind} est SIGNALE`);
  }
  check(appels === 0, "RR8: AUCUNE action de reparation declenchee sur ces cas");
  const sig = evts.filter((x) => x.e === "repair.signalement");
  check(sig.length === 4, "RR8: chaque cas produit un signalement visible");
  check(
    sig.some((s) => /liste VIDE sans erreur/.test(s.p.raison)),
    "RR8: le piege Discord (permission manquante = liste vide sans erreur) est explicite"
  );

  // une panne INCONNUE est signalee, pas bricolee
  const r = await tracker.tenter("canal:tg", "panne-jamais-vue", action);
  check(r.tente === false, "RR8: une panne INCONNUE n'est pas reparee a l'aveugle");
  check(
    evts.some((x) => x.e === "repair.signalement" && x.p.inconnue === true),
    "RR8: elle est signalee comme inconnue"
  );
  check(appels === 0, "RR8: toujours aucune action declenchee");

  // le classement est EXPLICITE, pas deduit d'un echec
  check(classifierPanne("agent-mort").reparable === true, "RR8: classement explicite (reparable)");
  check(
    classifierPanne("token-invalide").reparable === false,
    "RR8: classement explicite (a signaler)"
  );
}

fs.rmSync(REPO, { recursive: true, force: true });
console.log(
  failures === 0
    ? "\nRELANCE ET REPARATION : RR1-RR8 = PASS (a sec)"
    : `\nRELANCE ET REPARATION : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
