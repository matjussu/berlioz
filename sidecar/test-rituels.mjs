// Rituels natifs : vecteurs R1-R7. Suite A SEC.
//
// MODE NOMINAL : MANUEL (correction de scope du 20/07). R7 verrouille le
// fait que rien ne se declenche seul par defaut ; R3 devient marginal.
//
// R5 est DISTINCT de R3 et le piege est subtil (remontee Jarvis) : ne pas
// faire de rafale et ne pas perdre de contenu sont deux exigences
// differentes. Trois jours d'extinction doivent produire UN brief, mais ce
// brief doit couvrir les TROIS jours.
// Usage : node test-rituels.mjs

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createRitual,
  runRitual,
  readRituals,
  missedOccurrences,
  dueRituals,
} from "./src/rituals/engine.mjs";
import { HEADERS } from "./src/rituals/render.mjs";

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-rituels-"));
let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

const T = (iso) => new Date(iso).getTime();

// digest FACTICE controle : on teste le rituel, pas l'agregation (elle a
// ses propres vecteurs D1-D8). Aucune agregation n'est reimplementee ici.
const digestVide = {
  slug: "roster",
  orders: [],
  blockers: [],
  prevu: [],
  approvals: { pending: [], recent: [] },
  counts: {},
};
const digestPlein = {
  slug: "roster",
  orders: [
    {
      order_id: "o1",
      title: "cabler le bus",
      to: "dev",
      status: "done",
      summary: "fait",
      dispatched_at: "2026-07-19T09:00:00.000Z",
    },
    {
      order_id: "o2",
      title: "deployer",
      to: "dev",
      status: "blocked",
      dispatched_at: "2026-07-18T09:00:00.000Z",
    },
  ],
  blockers: [
    {
      kind: "order-blocked",
      order_id: "o2",
      title: "deployer",
      agent: "dev",
      reason: "cle manquante",
      since: "2026-07-19T09:00:00.000Z",
    },
  ],
  prevu: [{ kind: "ordre-en-cours", order_id: "o3", title: "lot 3", agent: "dev" }],
  approvals: { pending: [], recent: [] },
  counts: {},
};

// ---------- R1 : rien a dire = LE DIRE ----------
{
  createRitual(WS, { slug: "brief-vide", kind: "brief", at: null, project: "roster" });
  const r = await runRitual(WS, "brief-vide", {
    buildDigest: () => digestVide,
    diffuse: async () => ({ ok: true }),
    manuel: true,
  });
  check(r.vide === true, "R1: le brief se declare vide");
  check(/Rien de nouveau/.test(r.text), "R1: il DIT qu'il n'a rien a dire");
  check(r.sections === 0, "R1: AUCUNE section fabriquee");
  check(
    !/CE QUI T'ATTEND|CE QUI EST PREVU/.test(r.text),
    "R1: pas de section vide affichee comme si elle avait du contenu"
  );
  check(r.text.split("\n").filter(Boolean).length <= 2, "R1: pas de remplissage");
}

// ---------- R2 : rien n'apparait qui ne soit dans l'agregation ----------
{
  createRitual(WS, { slug: "brief-plein", kind: "brief", at: null, project: "roster" });
  const r = await runRitual(WS, "brief-plein", {
    buildDigest: () => digestPlein,
    diffuse: async () => ({ ok: true }),
    manuel: true,
  });
  check(/deployer/.test(r.text), "R2: le blocage present dans les donnees apparait");
  check(/cle manquante/.test(r.text), "R2: son motif apparait");
  check(/lot 3/.test(r.text), "R2: le prevu apparait");
  // GARANTIE CENTRALE : chaque titre du texte vient des donnees
  const titresDonnees = [
    ...digestPlein.orders.map((o) => o.title),
    ...digestPlein.prevu.map((p) => p.title),
  ];
  const lignesPuces = r.text
    .split("\n")
    .filter((l) => l.trim().startsWith("- "))
    .map((l) => l.trim().slice(2));
  const inventees = lignesPuces.filter(
    (l) => !titresDonnees.some((t) => l.includes(t))
  );
  check(
    inventees.length === 0,
    `R2: AUCUN element invente (${inventees.length} ligne(s) sans source dans les donnees)`
  );
}

// ---------- R3 : pas de rafale apres une longue extinction ----------
{
  createRitual(WS, {
    slug: "brief-matin",
    kind: "brief",
    at: "08:00",
    project: "roster",
    actif: true, // l'automatisme se DEMANDE explicitement (correction 20/07)
  });
  // dernier succes il y a 3 jours
  const data = readRituals(WS);
  const r = data.rituals.find((x) => x.slug === "brief-matin");
  r.last_success_at = "2026-07-17T08:00:00.000Z";
  fs.writeFileSync(
    path.join(WS, "services", "rituals", "rituals.json"),
    JSON.stringify(data, null, 2) + "\n"
  );

  const maintenant = T("2026-07-20T09:00:00.000Z");
  const manquees = missedOccurrences(r, maintenant);
  check(manquees.length === 3, `R3: 3 occurrences manquees detectees (${manquees.length})`);

  const due = dueRituals(WS, maintenant);
  check(due.filter((s) => s === "brief-matin").length === 1, "R3: UN seul declenchement du");

  const res = await runRitual(WS, "brief-matin", {
    buildDigest: () => digestPlein,
    diffuse: async () => ({ ok: true }),
    maintenant,
  });
  check(res.en_retard !== null, "R3: le retard est MENTIONNE, pas masque");
  check(res.en_retard.occurrences_manquees === 3, "R3: le nombre d'occurrences manquees est dit");
  check(/EN RETARD/.test(res.text), "R3: la mention figure dans le texte diffuse");
  // apres execution, plus rien n'est du : pas de rafale
  const apres = dueRituals(WS, maintenant);
  check(!apres.includes("brief-matin"), "R3: plus aucun declenchement en attente");
}

// ---------- R5 : le brief unique COUVRE toute la periode ----------
// Distinct de R3 : ne pas faire de rafale et ne pas perdre de contenu sont
// deux exigences differentes.
{
  createRitual(WS, {
    slug: "brief-couvre",
    kind: "brief",
    at: "08:00",
    project: "roster",
    actif: true,
  });
  const data = readRituals(WS);
  const r = data.rituals.find((x) => x.slug === "brief-couvre");
  r.last_success_at = "2026-07-17T08:00:00.000Z";
  r.seen_order_ids = ["o-ancien"]; // ce qui avait deja ete vu
  fs.writeFileSync(
    path.join(WS, "services", "rituals", "rituals.json"),
    JSON.stringify(data, null, 2) + "\n"
  );

  const maintenant = T("2026-07-20T09:00:00.000Z");
  // des ordres sont arrives PENDANT les 3 jours d'extinction
  const digestPeriode = {
    ...digestPlein,
    orders: [
      { order_id: "o-ancien", title: "avant extinction", to: "dev", status: "done", dispatched_at: "2026-07-16T09:00:00.000Z" },
      { order_id: "j18", title: "arrive le 18", to: "dev", status: "done", dispatched_at: "2026-07-18T10:00:00.000Z" },
      { order_id: "j19", title: "arrive le 19", to: "dev", status: "done", dispatched_at: "2026-07-19T10:00:00.000Z" },
      { order_id: "j20", title: "arrive le 20", to: "dev", status: "done", dispatched_at: "2026-07-20T08:00:00.000Z" },
    ],
  };
  const res = await runRitual(WS, "brief-couvre", {
    buildDigest: () => digestPeriode,
    diffuse: async () => ({ ok: true }),
    maintenant,
  });
  check(/arrive le 18/.test(res.text), "R5: le contenu du 18 est couvert");
  check(/arrive le 19/.test(res.text), "R5: le contenu du 19 est couvert");
  check(/arrive le 20/.test(res.text), "R5: le contenu du 20 est couvert");
  check(
    !/avant extinction/.test(res.text),
    "R5: ce qui avait deja ete vu n'est pas repete"
  );
}

// ---------- R4 : le report d'un item ouvert est explicite ----------
{
  createRitual(WS, { slug: "digest-soir", kind: "digest", at: null, project: "roster" });
  const res = await runRitual(WS, "digest-soir", {
    buildDigest: () => digestPlein,
    diffuse: async () => ({ ok: true }),
    manuel: true,
    maintenant: T("2026-07-20T19:00:00.000Z"),
  });
  check(/RESTE OUVERT/.test(res.text), "R4: section de report presente");
  check(/deployer/.test(res.text), "R4: l'item ouvert est NOMME, pas disparu");
  check(/ouvert depuis/.test(res.text), "R4: son anciennete est dite");
  check(/LIVRE/.test(res.text) && /cabler le bus/.test(res.text), "R4: le livre est distingue");
}

// ---------- R6 : le marqueur n'avance QU'APRES diffusion reussie ----------
{
  createRitual(WS, {
    slug: "brief-diffuse",
    kind: "brief",
    at: null,
    project: "roster",
    destination: { connector: "tg:test", conversation_id: "111" },
  });
  const avant = readRituals(WS).rituals.find((x) => x.slug === "brief-diffuse");
  check(avant.last_success_at === null, "R6: marqueur vierge au depart");

  // diffusion en ECHEC
  const echec = await runRitual(WS, "brief-diffuse", {
    buildDigest: () => digestPlein,
    diffuse: async () => ({ ok: false, error: "canal injoignable" }),
    manuel: true,
  });
  check(echec.diffusion_ok === false, "R6: echec de diffusion detecte");
  check(echec.marqueur_avance === false, "R6: le marqueur N'AVANCE PAS");
  const apresEchec = readRituals(WS).rituals.find((x) => x.slug === "brief-diffuse");
  check(
    apresEchec.last_success_at === null,
    "R6: la periode n'est pas perdue silencieusement"
  );

  // diffusion reussie
  const ok = await runRitual(WS, "brief-diffuse", {
    buildDigest: () => digestPlein,
    diffuse: async () => ({ ok: true }),
    manuel: true,
  });
  check(ok.marqueur_avance === true, "R6: le marqueur avance apres succes");
  const apresOk = readRituals(WS).rituals.find((x) => x.slug === "brief-diffuse");
  check(apresOk.last_success_at !== null, "R6: marqueur pose");
  check(apresOk.seen_order_ids.length === 2, "R6: ce qui a ete diffuse est memorise");
}

// ---------- R7 : RIEN ne se declenche seul par defaut ----------
// Correction de scope du 20/07 : le mode nominal est MANUEL. Matteo veut
// declencher son digest lui-meme ; sa preference "declenchement manuel,
// pas de cron" est tracee depuis avril.
{
  // un rituel cree sans `at` est manuel : il n'est jamais du
  createRitual(WS, { slug: "digest-manuel", kind: "digest", project: "roster" });
  const manuel = readRituals(WS).rituals.find((x) => x.slug === "digest-manuel");
  check(manuel.at === null, "R7: sans `at`, le rituel est MANUEL");
  check(manuel.actif === true, "R7: manuel et actif = utilisable a la demande");
  check(
    !dueRituals(WS, T("2026-07-21T23:59:00.000Z")).includes("digest-manuel"),
    "R7: un rituel manuel n'est JAMAIS du, quelle que soit l'heure"
  );

  // un rituel PROGRAMME sans demande explicite est inactif
  createRitual(WS, {
    slug: "digest-programme",
    kind: "digest",
    at: "19:00",
    project: "roster",
  });
  const prog = readRituals(WS).rituals.find((x) => x.slug === "digest-programme");
  check(
    prog.actif === false,
    "R7: un rituel PROGRAMME est INACTIF par defaut - l'automatisme se demande"
  );
  check(
    !dueRituals(WS, T("2026-07-21T20:00:00.000Z")).includes("digest-programme"),
    "R7: donc il ne part pas tout seul"
  );

  // il fonctionne quand meme a la demande
  const res = await runRitual(WS, "digest-manuel", {
    buildDigest: () => digestPlein,
    diffuse: async () => ({ ok: true }),
    manuel: true,
  });
  check(res.text.length > 0, "R7: le digest manuel produit bien sa sortie");
  check(
    /RESTE OUVERT/.test(res.text),
    "R7: il couvre la periode depuis le dernier digest diffuse"
  );
}

// ---------- R8 : FAITS et POINTS DE VUE ne se melangent JAMAIS ----------
// Arbitrage Matteo : il veut les deux, mais doit toujours pouvoir
// distinguer "trois ordres livres" (fait verifiable) de "je pense que le
// prochain lot prendra plus longtemps" (jugement d'un agent).
{
  createRitual(WS, { slug: "digest-complet", kind: "digest", project: "roster" });

  // MODE RAPIDE : aucun bilan demande, aucune session consommee
  let bilansDemandes = 0;
  const rapide = await runRitual(WS, "digest-complet", {
    buildDigest: () => digestPlein,
    diffuse: async () => ({ ok: true }),
    collectBilans: async () => {
      bilansDemandes++;
      return [];
    },
    manuel: true,
    mode: "rapide",
  });
  check(bilansDemandes === 0, "R8: mode rapide ne demande AUCUN bilan (0 session)");
  check(rapide.mode === "rapide", "R8: mode rapporte");
  check(!rapide.text.includes(HEADERS.bilans), "R8: aucune section bilans en mode rapide");

  // MODE COMPLET : bilans demandes et rendus A PART
  const PHRASE_BILAN = "je pense que le prochain lot prendra plus longtemps";
  const complet = await runRitual(WS, "digest-complet", {
    buildDigest: () => digestPlein,
    diffuse: async () => ({ ok: true }),
    collectBilans: async (agents) => {
      bilansDemandes++;
      return agents.map((a) => ({ agent: a, texte: PHRASE_BILAN }));
    },
    manuel: true,
    mode: "complet",
    maintenant: T("2026-07-20T19:00:00.000Z"),
  });
  check(bilansDemandes === 1, "R8: mode complet demande les bilans");
  check(complet.mode === "complet", "R8: mode complet rapporte");
  check(complet.text.includes(HEADERS.faits), "R8: en-tete RELEVE present");
  check(complet.text.includes(HEADERS.bilans), "R8: en-tete BILANS present");
  check(
    /non verifies/.test(HEADERS.bilans),
    "R8: l'en-tete DIT que les bilans ne sont pas verifies"
  );

  // ETANCHEITE, dans les deux sens
  const iFaits = complet.text.indexOf(HEADERS.faits);
  const iBilans = complet.text.indexOf(HEADERS.bilans);
  const zoneFaits = complet.text.slice(iFaits, iBilans);
  const zoneBilans = complet.text.slice(iBilans);
  check(
    !zoneFaits.includes(PHRASE_BILAN),
    "R8: une phrase de bilan n'apparait JAMAIS dans la section factuelle"
  );
  check(
    !/RESTE OUVERT|LIVRE \(/.test(zoneBilans),
    "R8: reciproquement, aucune section factuelle dans la zone des bilans"
  );
  check(
    zoneBilans.includes(PHRASE_BILAN),
    "R8: le point de vue figure bien, mais a sa place"
  );
}

fs.rmSync(WS, { recursive: true, force: true });
console.log(
  failures === 0
    ? "\nRITUELS NATIFS : R1-R8 = PASS (a sec, faits et points de vue jamais melanges)"
    : `\nRITUELS NATIFS : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
