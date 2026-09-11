// VECTEUR DE LA GARDE DE verify:fenetre (11/09) : le vecteur ne monte une
// branche que dans un worktree jetable dedie, jamais dans l'arbre principal.
//
// DECOR : des depots git TEMPORAIRES sous os.tmpdir(), crees et detruits ici.
// Aucun geste sur le depot berlioz : sur lui, la garde est seulement EVALUEE
// (lecture : stat et rev-parse), c'est le temoin G6.
//
// FALSIFICATION (regle 9) :
//   ROSTER_SABOTAGE=fenetre-garde-fragile node --test verify/fenetre-garde.test.mjs
// La garde levee accepte tout : G1 (arbre principal), G2, G4, G5, G5b et G6
// (l'arbre de production reel) doivent rougir. G3 (temoin positif) et G7
// (lecture du source) n'en dependent pas.

import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ENV_ARBRE, arbreJetable } from "./fenetre-garde.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const git = (cwd, ...args) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

// Le decor : un depot temporaire et un worktree lie, a nous seuls.
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "fenetre-garde-"));
const DEPOT = path.join(TMP, "depot");
const JETABLE = path.join(TMP, "jetable");
fs.mkdirSync(DEPOT);
git(DEPOT, "init", "-q", "-b", "main");
git(DEPOT, "config", "user.email", "garde@exemple.invalid");
git(DEPOT, "config", "user.name", "garde");
fs.writeFileSync(path.join(DEPOT, "a.txt"), "a\n");
git(DEPOT, "add", "a.txt");
git(DEPOT, "commit", "-q", "-m", "decor");
git(DEPOT, "worktree", "add", "-q", "-b", "jetable", JETABLE);
after(() => fs.rmSync(TMP, { recursive: true, force: true }));

// L'arbre principal du depot qui porte CE fichier : l'arbre qui sert la
// production (~/projets/berlioz) quand le test tourne depuis n'importe quel
// worktree de berlioz. Derive, pas ecrit en dur.
const PRINCIPAL = path.dirname(fs.realpathSync(path.resolve(ICI, git(ICI, "rev-parse", "--git-common-dir"))));

// L'environnement du test : celui du processus (le levier y vit), SANS le nom
// de l'arbre jetable, qu'on pose cas par cas.
const env = (extra = {}) => {
  const e = { ...process.env, ...extra };
  if (!(ENV_ARBRE in extra)) delete e[ENV_ARBRE];
  return e;
};

test("G1 l'arbre principal d'un depot est refuse, meme nomme", () => {
  const r = arbreJetable(DEPOT, { env: env({ [ENV_ARBRE]: DEPOT }) });
  assert.equal(r.ok, false, r.raison);
  assert.match(r.raison, /PRINCIPAL/);
});

test("G2 un worktree lie NON nomme est refuse", () => {
  const r = arbreJetable(JETABLE, { env: env() });
  assert.equal(r.ok, false, r.raison);
  assert.match(r.raison, new RegExp(ENV_ARBRE));
});

test("G3 TEMOIN POSITIF : un worktree lie nomme comme jetable est accepte", () => {
  const r = arbreJetable(JETABLE, { env: env({ [ENV_ARBRE]: JETABLE }) });
  assert.equal(r.ok, true, r.raison);
});

test("G4 un worktree lie, mais le nom designe un autre arbre : refuse", () => {
  const r = arbreJetable(JETABLE, { env: env({ [ENV_ARBRE]: DEPOT }) });
  assert.equal(r.ok, false, r.raison);
});

test("G5 un dossier qui n'est pas un arbre git : refuse", () => {
  const vide = fs.mkdtempSync(path.join(TMP, "vide-"));
  const r = arbreJetable(vide, { env: env({ [ENV_ARBRE]: vide }) });
  assert.equal(r.ok, false, r.raison);
});

test("G5b un sous-dossier du worktree jetable n'en est pas la racine : refuse", () => {
  const sous = path.join(JETABLE, "sous");
  fs.mkdirSync(sous, { recursive: true });
  const r = arbreJetable(sous, { env: env({ [ENV_ARBRE]: sous }) });
  assert.equal(r.ok, false, r.raison);
});

test("G6 TEMOIN : l'arbre principal de ce depot, qui sert la production, est refuse meme nomme", () => {
  assert.ok(
    fs.statSync(path.join(PRINCIPAL, ".git")).isDirectory(),
    `decor : ${PRINCIPAL} porte un .git DOSSIER (arbre principal)`,
  );
  const r = arbreJetable(PRINCIPAL, { env: env({ [ENV_ARBRE]: PRINCIPAL }) });
  assert.equal(r.ok, false, `${PRINCIPAL} : ${r.raison}`);
  assert.match(r.raison, /PRINCIPAL/);
});

test("G7 le vecteur evalue la garde AVANT la config, et toute ecriture dans .git passe par elle", () => {
  const src = fs.readFileSync(path.join(ICI, "fenetre-deploiement.verif.mjs"), "utf8");
  const iGarde = src.indexOf("arbreJetable(ARBRE_TRAVAIL)");
  const iConfig = src.indexOf("fs.existsSync(CONFIG)");
  assert.ok(iGarde > 0 && iConfig > 0 && iGarde < iConfig, `garde en ${iGarde}, lecture de la config en ${iConfig}`);
  // Aucune commande qui ECRIT dans le .git n'est appelee en direct. La lecture
  // (`branch --list`, `rev-parse`) reste permise.
  const directes = src.match(/git\(ARBRE_TRAVAIL,\s*"(switch|checkout|reset|commit|stash|branch)"(?!,\s*"--list")/g) ?? [];
  assert.deepEqual(directes, [], `appels directs qui ecrivent dans .git : ${directes.join(" | ")}`);
  // Temoin de la lecture : les ecritures existent bien, et passent par la garde.
  const mutants = src.match(/gitMutant\(/g) ?? [];
  assert.ok(mutants.length >= 5, `definition et quatre ecritures par gitMutant (${mutants.length})`);
});
