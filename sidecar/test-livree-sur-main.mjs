// LE BADGE "SUR MAIN" ET LE RESET QUOTIDIEN DE LIVREE - vecteur du Lot C (26/08).
//
// MODELE (tranche par Matteo, relaye par Jarvis) : "sur main" est un BADGE, pas
// un gate. L'entree en Livree = order-done (fini + pushe) ; on ne bloque pas la
// progression sur un merge groupe. Le badge dit "pas encore sur main" tant que
// non merge, "sur main" une fois le livrable REELLEMENT ancestre d'origin/main
// (git merge-base --is-ancestor, temoin LOCAL, pas gh).
//
// RESET quotidien - la regle qui ne doit PAS re-vanish (coeur de la demande) :
//   - une carte DEJA sur main un JOUR PRECEDENT est archivee (retiree du planning
//     live ; l'historique reste au vault) ;
//   - une carte fini-mais-PAS-encore-sur-main NE disparait JAMAIS : elle persiste
//     jusqu'a son merge, puis vieillit au reset suivant ;
//   - une carte sur main AUJOURD'HUI reste (Livree du jour).
// C'est une DERIVATION pure (recalculee a chaque rendu) : le reset se fait par
// construction a la frontiere de jour, sans cron.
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
check(estSurMain(WORK, "0".repeat(40), { ref: "origin/main" }) === false, "ESTSURMAIN-3 : un sha inconnu degrade en false, pas d'exception");
check(estSurMain(path.join(ROOT, "pas-un-depot"), shaA) === false, "ESTSURMAIN-4 : un chemin non-depot degrade en false");
check(
  estSurMain(WORK, shaB, { ref: "origin/main", fetch: true }) === false,
  "ESTSURMAIN-5 : avec fetch, un commit non pousse reste hors main (le fetch ne casse pas le flux)"
);

// ---------------------------------------------------------------------------
// PART 2 & 3 - consommation merge-done + enrichissement badge + reset.
// ---------------------------------------------------------------------------
const projects = [{ slug: "p", repos: [WORK] }];
const NOW = Date.parse("2026-08-26T12:00:00.000Z");
const today = new Date(NOW).toISOString();
const yesterday = new Date(NOW - 24 * 3600 * 1000).toISOString();

let seq = 0;
function ev(oid, type, ts, extra = {}) {
  return { id: `e${++seq}`, ts, from: "jarvis", to: "a1", type, payload: { order_id: oid, ...extra } };
}
const envelopes = [
  // o1 : fini + merge sur main AUJOURD'HUI -> sur_main true, pas archivee.
  ev("o1", "order", today, { title: "O1", project: "p" }),
  ev("o1", "order-done", today, { summary: "fait" }),
  ev("o1", "merge-done", today, { merge_sha: shaA }),
  // o2 : merge sur main un JOUR PRECEDENT -> sur_main true, archivee true.
  ev("o2", "order", yesterday, { title: "O2", project: "p" }),
  ev("o2", "order-done", yesterday, { summary: "fait" }),
  ev("o2", "merge-done", yesterday, { merge_sha: shaA }),
  // o3 : fini un JOUR PRECEDENT, PAS encore merge -> jamais archivee (survit).
  ev("o3", "order", yesterday, { title: "O3", project: "p" }),
  ev("o3", "order-done", yesterday, { summary: "fait, pas encore merge" }),
  // o4 : fini + merge-done d'un sha PAS sur main -> badge "pas encore sur main".
  ev("o4", "order", today, { title: "O4", project: "p" }),
  ev("o4", "order-done", today, { summary: "fait" }),
  ev("o4", "merge-done", today, { merge_sha: shaB }),
];

const orders = ordersFromBus(envelopes, projects);
const by = (oid) => orders.find((o) => o.order_id === oid);

// Consommation merge-done (pur, avant tout git).
check(by("o1")?.merge_sha === shaA, "MERGEDONE-1 : merge-done pose le merge_sha sur l'ordre");
check(by("o1")?.merge_done_at === today, "MERGEDONE-2 : merge-done pose l'instant du merge");
check(by("o1")?.status === "done", "MERGEDONE-3 : l'ordre reste done (l'entree Livree ne depend pas du merge)");
check(by("o3")?.merge_sha == null, "MERGEDONE-4 : un ordre sans merge-done n'a pas de merge_sha");

// Enrichissement badge + reset (git + jour).
enrichirSurMain(orders, projects, { now: NOW, fetch: false });

check(by("o1")?.sur_main === true, "BADGE-1 : un merge ancestre d'origin/main -> badge sur main (temoin positif)");
check(by("o4")?.sur_main === false, "BADGE-2 : un merge PAS sur main -> badge pas-encore-sur-main");
check(by("o3")?.sur_main === false, "BADGE-3 : un ordre sans merge -> pas sur main");

check(by("o1")?.archivee === false, "RESET-1 : sur main AUJOURD'HUI -> reste (Livree du jour)");
check(by("o2")?.archivee === true, "RESET-2 : sur main un JOUR PRECEDENT -> archivee (retiree du planning live)");
check(by("o3")?.archivee === false, "RESET-3 : fini un jour precedent mais PAS sur main -> SURVIT (temoin positif du reset)");
check(by("o4")?.archivee === false, "RESET-4 : fini pas-encore-sur-main du jour -> reste");

fs.rmSync(ROOT, { recursive: true, force: true });
console.log(echecs === 0 ? "\nLIVREE SUR MAIN : tout est vert" : `\nLIVREE SUR MAIN : ${echecs} echec(s)`);
process.exit(echecs === 0 ? 0 : 1);
