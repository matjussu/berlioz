// LE BADGE "SUR MAIN" ET LE RESET QUOTIDIEN DE LIVREE - Lot C (26/08), porte a
// FORM 2 le 04/09.
//
// MODELE (Matteo) : "sur main" est un BADGE, pas un gate. L'entree en Livree =
// order-done (fini + pushe) ; on ne bloque pas la progression sur un merge. Le
// badge dit "pas encore sur main" tant que non merge, "sur main" une fois le
// livrable REELLEMENT ancestre d'origin/main (git merge-base --is-ancestor,
// temoin LOCAL, pas gh).
//
// FORM 2 (04/09) : la source du badge est head_sha, la TETE DE BRANCHE que
// l'agent porte sur order-done (git rev-parse HEAD au done, deja pousse). Une PR
// mergee EN --merge rend ce sha ancestre d'origin/main -> sur_main. FINI
// l'enveloppe merge-done (elle n'a jamais eu de producteur, mesure du 04/09).
//
// CUTOFF LEGACY : le vieux stock d'avant Form 2 n'a pas de head_sha (sur-main
// incalculable). Decision Matteo 04/09 : on le vide d'un coup - une carte SANS
// head_sha done avant le cutoff (2026-09-04) est archivee. Un done SANS head_sha
// APRES le cutoff (oubli) SURVIT (fail-safe).
//
// RESET quotidien - la regle qui ne doit PAS re-vanish : une carte fini-mais-PAS
// -sur-main NE disparait JAMAIS. C'est une DERIVATION pure (recalculee a chaque
// rendu), reset par construction a la frontiere de jour, sans cron.
//
// Deux leviers, un par propriete : sur-main-toujours-vrai (le badge doit savoir
// mentir) et reset-vanish-non-sur-main (le reset ne doit pas archiver un
// non-merge). Vert sans levier, rouge sous chacun.
//
// Usage : node test-livree-sur-main.mjs   (exit 0 = tout passe)

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ordersFromBus, estSurMain, enrichirSurMain } from "./src/projects/aggregate.mjs";

let echecs = 0;
function check(cond, libelle) {
  if (cond) console.log(`OK   ${libelle}`);
  else {
    echecs++;
    console.log(`FAIL ${libelle}`);
  }
}

// ---------------------------------------------------------------------------
// FIXTURE GIT REELLE : un depot work avec un origin/main. shaA est POUSSE (donc
// ancestre d'origin/main), shaB est un commit local NON pousse (pas sur main).
// head_sha REEL, jamais un placeholder : un sha inconnu degrade estSurMain en
// false (ESTSURMAIN-3), donc un faux head_sha ferait SURVIVRE la carte, jamais
// archiver a tort.
// ---------------------------------------------------------------------------
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "livree-sur-main-"));
const ORIGIN = path.join(ROOT, "origin.git");
const WORK = path.join(ROOT, "work");
const GENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@t",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@t",
};
spawnSync("git", ["init", "--bare", ORIGIN], { encoding: "utf8" });
spawnSync("git", ["init", WORK], { encoding: "utf8" });
function g(args) {
  const r = spawnSync("git", ["-C", WORK, ...args], { encoding: "utf8", env: GENV });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return (r.stdout || "").trim();
}
g(["checkout", "-b", "main"]);
fs.writeFileSync(path.join(WORK, "a.txt"), "A");
g(["add", "-A"]);
g(["commit", "-m", "A"]);
const shaA = g(["rev-parse", "HEAD"]);
g(["remote", "add", "origin", ORIGIN]);
g(["push", "-u", "origin", "main"]);
fs.writeFileSync(path.join(WORK, "b.txt"), "B");
g(["add", "-A"]);
g(["commit", "-m", "B"]);
const shaB = g(["rev-parse", "HEAD"]);

// ---------------------------------------------------------------------------
// PART 1 - le helper pur estSurMain (INCHANGE par Form 2).
// ---------------------------------------------------------------------------
check(estSurMain(WORK, shaA, { ref: "origin/main" }) === true, "ESTSURMAIN-1 : un commit pousse est ancestre d'origin/main");
check(estSurMain(WORK, shaB, { ref: "origin/main" }) === false, "ESTSURMAIN-2 : un commit local non pousse n'est PAS sur main (== le cas --squash : sha reecrit hors main)");
check(estSurMain(WORK, "0".repeat(40), { ref: "origin/main" }) === false, "ESTSURMAIN-3 : un sha inconnu (placeholder) degrade en false, pas d'exception");
check(estSurMain(path.join(ROOT, "pas-un-depot"), shaA) === false, "ESTSURMAIN-4 : un chemin non-depot degrade en false");

// ---------------------------------------------------------------------------
// PART 2 & 3 - head_sha sur order-done -> badge -> reset + cutoff legacy.
// NOW est APRES le cutoff (2026-09-04) : "yesterday" (2026-09-05) est un jour
// precedent ET >= cutoff ; le stock legacy est date d'AVANT le cutoff.
// ---------------------------------------------------------------------------
const projects = [{ slug: "p", repos: [WORK] }];
const NOW = Date.parse("2026-09-06T12:00:00.000Z");
const today = new Date(NOW).toISOString();
const yesterday = new Date(NOW - 24 * 3600 * 1000).toISOString(); // 2026-09-05, >= cutoff
const legacy = "2026-08-26T12:00:00.000Z"; // < cutoff 2026-09-04

let seq = 0;
function ev(oid, type, ts, extra = {}) {
  return { id: `e${++seq}`, ts, from: "jarvis", to: "a1", type, payload: { order_id: oid, ...extra } };
}
const envelopes = [
  // o1 : head_sha sur main AUJOURD'HUI -> sur_main true, reste (Livree du jour).
  ev("o1", "order", today, { title: "O1", project: "p" }),
  ev("o1", "order-done", today, { summary: "fait", head_sha: shaA }),
  // o2 (CAS G1) : head_sha sur main un JOUR PRECEDENT -> archivee.
  ev("o2", "order", yesterday, { title: "O2", project: "p" }),
  ev("o2", "order-done", yesterday, { summary: "fait", head_sha: shaA }),
  // o3 (CAS G2 + garde --squash) : head_sha PAS ancestre (non merge / squash) ->
  // sur_main false -> SURVIT, meme un jour precedent.
  ev("o3", "order", yesterday, { title: "O3", project: "p" }),
  ev("o3", "order-done", yesterday, { summary: "fini, pas merge", head_sha: shaB }),
  // o4 (CAS G3) : LEGACY, aucun head_sha, done AVANT le cutoff -> archivee.
  ev("o4", "order", legacy, { title: "O4", project: "p" }),
  ev("o4", "order-done", legacy, { summary: "vieux stock" }),
  // o5 (CAS G4) : aucun head_sha, done APRES le cutoff (oubli post-fix) -> SURVIT.
  ev("o5", "order", yesterday, { title: "O5", project: "p" }),
  ev("o5", "order-done", yesterday, { summary: "head_sha oublie" }),
];

const orders = ordersFromBus(envelopes, projects);
const by = (oid) => orders.find((o) => o.order_id === oid);

// head_sha pose par order-done (lecture pure, avant tout git).
check(by("o1")?.head_sha === shaA, "HEADSHA-1 : order-done pose head_sha sur l'ordre");
check(by("o1")?.status === "done", "HEADSHA-2 : l'ordre reste done (l'entree Livree ne depend pas du badge)");
check(by("o4")?.head_sha == null, "HEADSHA-3 : un order-done sans head_sha (legacy) n'a pas de head_sha");

// Enrichissement badge + reset (git + jour + cutoff).
enrichirSurMain(orders, projects, { now: NOW, fetch: false });

check(by("o1")?.sur_main === true, "BADGE-1 : head_sha ancestre d'origin/main -> badge sur main (temoin positif)");
check(by("o3")?.sur_main === false, "BADGE-2 : head_sha PAS ancestre -> badge pas-encore-sur-main (rougit sous sur-main-toujours-vrai)");
check(by("o4")?.sur_main === false, "BADGE-3 : legacy sans head_sha -> aucun appel git, pas sur main");

check(by("o1")?.archivee === false, "G-jour : sur main AUJOURD'HUI -> reste (Livree du jour)");
check(by("o2")?.archivee === true, "G1 : head_sha sur main un JOUR PRECEDENT -> ARCHIVEE");
check(by("o3")?.archivee === false, "G2 : head_sha fini-mais-PAS-sur-main -> SURVIT (garde-fou Matteo ; == cas --squash ; rougit sous reset-vanish-non-sur-main)");
check(by("o4")?.archivee === true, "G3 : LEGACY (sans head_sha) done avant le cutoff -> ARCHIVEE (vide le vieux stock)");
check(by("o5")?.archivee === false, "G4 : sans head_sha done APRES le cutoff (oubli) -> SURVIT (fail-safe)");

fs.rmSync(ROOT, { recursive: true, force: true });
console.log(echecs === 0 ? "\nLIVREE SUR MAIN : tout est vert" : `\nLIVREE SUR MAIN : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
