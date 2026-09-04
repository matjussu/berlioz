// LE BADGE "SUR MAIN" (DEV-ONLY) - Lot C (26/08), porte a Form 2 puis au badge
// dev-only le 04/09 (pivot archivage-manuel).
//
// "sur main" est un BADGE dev-only : head_sha (la tete de branche portee par
// order-done, git rev-parse HEAD au done) est ancetre d'origin/main -> sur_main
// true (git merge-base --is-ancestor, temoin LOCAL). Un projet DEV sans head_sha
// reste false ("pas encore sur main"). Un projet NON-DEV (sans depot) -> sur_main
// NULL -> AUCUN badge (colonnes-planning masque le badge sur null).
//
// L'ARCHIVAGE de la colonne Livree n'est PLUS derive ici : il est MANUEL
// (clore/rouvrir), teste dans src/lib/colonnes-planning.test.mjs.
//
// Levier : sur-main-toujours-vrai (le badge doit savoir mentir). Vert sans
// levier, rouge dessous.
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
// false (ESTSURMAIN-3).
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
// PART 1 - le helper pur estSurMain.
// ---------------------------------------------------------------------------
check(estSurMain(WORK, shaA, { ref: "origin/main" }) === true, "ESTSURMAIN-1 : un commit pousse est ancestre d'origin/main");
check(estSurMain(WORK, shaB, { ref: "origin/main" }) === false, "ESTSURMAIN-2 : un commit local non pousse n'est PAS sur main");
check(estSurMain(WORK, "0".repeat(40), { ref: "origin/main" }) === false, "ESTSURMAIN-3 : un sha inconnu (placeholder) degrade en false, pas d'exception");
check(estSurMain(path.join(ROOT, "pas-un-depot"), shaA) === false, "ESTSURMAIN-4 : un chemin non-depot degrade en false");

// ---------------------------------------------------------------------------
// PART 2 - head_sha sur order-done -> BADGE dev-only.
// Deux projets : "dev" (avec depot) et "nodev" (sans depot).
// ---------------------------------------------------------------------------
const projects = [
  { slug: "dev", repos: [WORK] },
  { slug: "nodev", repos: [] },
];
const T = "2026-09-04T12:00:00.000Z";
let seq = 0;
function ev(oid, type, ts, extra = {}) {
  return { id: `e${++seq}`, ts, from: "jarvis", to: "a1", type, payload: { order_id: oid, ...extra } };
}
const envelopes = [
  // o1 : DEV, head_sha sur main -> badge sur main.
  ev("o1", "order", T, { title: "O1", project: "dev" }),
  ev("o1", "order-done", T, { summary: "fait", head_sha: shaA }),
  // o2 : DEV, head_sha PAS sur main -> badge pas-encore-sur-main.
  ev("o2", "order", T, { title: "O2", project: "dev" }),
  ev("o2", "order-done", T, { summary: "fini, pas merge", head_sha: shaB }),
  // o3 : DEV, aucun head_sha -> reste false ("pas encore sur main"), zero appel git.
  ev("o3", "order", T, { title: "O3", project: "dev" }),
  ev("o3", "order-done", T, { summary: "fini" }),
  // o4 : NON-DEV (projet sans depot), meme avec head_sha -> sur_main NULL, aucun badge.
  ev("o4", "order", T, { title: "O4", project: "nodev" }),
  ev("o4", "order-done", T, { summary: "fini cote non-dev", head_sha: shaA }),
];

const orders = ordersFromBus(envelopes, projects);
const by = (oid) => orders.find((o) => o.order_id === oid);

// head_sha pose par order-done (lecture pure, avant tout git).
check(by("o1")?.head_sha === shaA, "HEADSHA-1 : order-done pose head_sha sur l'ordre");
check(by("o1")?.status === "done", "HEADSHA-2 : l'ordre reste done");
check(by("o3")?.head_sha == null, "HEADSHA-3 : un order-done sans head_sha n'a pas de head_sha");

// Enrichissement badge dev-only (git).
enrichirSurMain(orders, projects, { fetch: false });

check(by("o1")?.sur_main === true, "BADGE-1 : DEV, head_sha ancestre d'origin/main -> sur main (temoin positif)");
check(by("o2")?.sur_main === false, "BADGE-2 : DEV, head_sha PAS ancestre -> pas-encore-sur-main (rougit sous sur-main-toujours-vrai)");
check(by("o3")?.sur_main === false, "BADGE-3 : DEV sans head_sha -> pas sur main (aucun appel git)");
check(by("o4")?.sur_main === null, "BADGE-4 : NON-DEV (projet sans depot) -> sur_main NULL -> AUCUN badge (dev-only)");

fs.rmSync(ROOT, { recursive: true, force: true });
console.log(echecs === 0 ? "\nBADGE SUR MAIN (dev-only) : tout est vert" : `\nBADGE SUR MAIN : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
