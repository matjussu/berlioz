// RESOLUTION DU NODE DU MOTEUR (sidecar/src/node-moteur.mjs), ordre 2026-09-15-1243.
//
// Chaque branche est exercee par injection : aucun vrai binaire, aucun vrai
// disque. Les cas exiges : surcharge valide ou invalide, plusieurs versions nvm,
// aucune >= 22, un --version qui echoue ou rend n'importe quoi, et l'interrupteur
// (systeme, v22, contenu inconnu, illisible, absent).
//
// FALSIFICATION : ROSTER_SABOTAGE=node-moteur-sans-verification node --test sidecar/node-moteur.test.mjs
//   -> le premier candidat nvm est pris sans lire sa version : les cas ou il est
//      < 22 ou illisible doivent rougir.
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { resoudreNodeMoteur, parserVersion } from "./src/node-moteur.mjs";

const HOME = "/maison";
const NVM = path.join(HOME, ".nvm", "versions", "node");
const binNvm = (v) => path.join(NVM, v, "bin", "node");
// Emplacements fixes (portage macOS v1, lot 3).
const HOMEBREW = "/opt/homebrew/bin/node";
const USRLOCAL = "/usr/local/bin/node";
const VOLTA = path.join(HOME, ".volta", "bin", "node");
const FNM = path.join(HOME, ".local", "share", "fnm", "node-versions");
const binFnm = (v) => path.join(FNM, v, "installation", "bin", "node");

/** Un decor : versions nvm/fnm presentes, versions rendues par --version, fichiers. */
function decor({ nvm = [], fnm = [], versions = {}, fichiers = {}, illisibles = [], env = {} } = {}) {
  const presents = new Set([...nvm.map(binNvm), ...fnm.map(binFnm), ...Object.keys(fichiers), ...illisibles, ...Object.keys(versions)]);
  return {
    env: { ROSTER_WORKSPACE: "/espace", ...env },
    home: HOME,
    existe: (p) => presents.has(p),
    listerDossier: (p) => {
      if (p === NVM) return nvm;
      if (p === FNM) return fnm;
      throw Object.assign(new Error("absent"), { code: "ENOENT" });
    },
    lireFichier: (p) => {
      if (illisibles.includes(p)) throw Object.assign(new Error("interdit"), { code: "EACCES" });
      return fichiers[p];
    },
    versionDe: (bin) => parserVersion(versions[bin]),
  };
}

test("parserVersion : v22.22.1 oui, texte quelconque non", () => {
  assert.equal(parserVersion("v22.22.1\n").majeure, 22);
  assert.equal(parserVersion("hello"), null);
  assert.equal(parserVersion("v22"), null);
  assert.equal(parserVersion(""), null);
});

test("plusieurs versions nvm : la plus haute >= 22", () => {
  const nvm = ["v18.1.0", "v22.9.0", "v20.20.2", "v22.22.1"];
  const versions = Object.fromEntries(nvm.map((v) => [binNvm(v), v]));
  const r = resoudreNodeMoteur(decor({ nvm, versions }));
  assert.equal(r.mode, "v22");
  assert.equal(r.source, "nvm");
  assert.equal(r.bin, binNvm("v22.22.1"));
  assert.equal(r.dossierBin, path.dirname(binNvm("v22.22.1")));
});

test("aucune version >= 22 : node du PATH, et c'est dit", () => {
  const nvm = ["v20.20.2", "v18.0.0"];
  const versions = Object.fromEntries(nvm.map((v) => [binNvm(v), v]));
  const r = resoudreNodeMoteur(decor({ nvm, versions }));
  assert.equal(r.mode, "systeme");
  assert.equal(r.source, "aucun-node-22");
  assert.equal(r.bin, null);
  assert.ok(r.messages.some((m) => /aucun node >= 22/.test(m)), r.messages.join(" | "));
});

test("dossier nvm absent : node du PATH", () => {
  const r = resoudreNodeMoteur(decor({}));
  assert.equal(r.mode, "systeme");
  assert.equal(r.source, "aucun-node-22");
});

test("--version qui echoue ou rend n'importe quoi : candidat ecarte, le suivant est pris", () => {
  const nvm = ["v24.0.0", "v23.1.0", "v22.1.0"];
  const versions = { [binNvm("v24.0.0")]: undefined, [binNvm("v23.1.0")]: "hello", [binNvm("v22.1.0")]: "v22.1.0" };
  const r = resoudreNodeMoteur(decor({ nvm, versions }));
  assert.equal(r.bin, binNvm("v22.1.0"));
  assert.equal(r.messages.filter((m) => /--version illisible/.test(m)).length, 2, r.messages.join(" | "));
});

test("un repertoire nvm annonce v22 mais son binaire rend v20 : ecarte", () => {
  const nvm = ["v22.22.1"];
  const r = resoudreNodeMoteur(decor({ nvm, versions: { [binNvm("v22.22.1")]: "v20.20.2" } }));
  assert.equal(r.mode, "systeme");
  assert.ok(r.messages.some((m) => /v20\.20\.2 < 22/.test(m)), r.messages.join(" | "));
});

test("surcharge BERLIOZ_NODE_BIN valide : prise", () => {
  const bin = "/opt/node24/bin/node";
  const r = resoudreNodeMoteur(decor({ versions: { [bin]: "v24.1.0" }, env: { BERLIOZ_NODE_BIN: bin } }));
  assert.equal(r.mode, "v22");
  assert.equal(r.source, "surcharge");
  assert.equal(r.bin, bin);
});

test("surcharge invalide (relative, absente, < 22, illisible) : refusee, dite, et la resolution continue", () => {
  const nvm = ["v22.22.1"];
  const base = { nvm, versions: { [binNvm("v22.22.1")]: "v22.22.1", "/opt/vieux/node": "v20.1.0", "/opt/muet/node": "bof" } };
  for (const [surcharge, raison] of [
    ["node", /non absolu/],
    ["/opt/absent/node", /absent/],
    ["/opt/vieux/node", /< 22/],
    ["/opt/muet/node", /--version illisible/],
  ]) {
    const r = resoudreNodeMoteur(decor({ ...base, env: { BERLIOZ_NODE_BIN: surcharge } }));
    assert.equal(r.source, "nvm", `surcharge ${surcharge}`);
    assert.equal(r.bin, binNvm("v22.22.1"));
    assert.ok(r.messages.some((m) => /refusee/.test(m) && raison.test(m)), `${surcharge} : ${r.messages.join(" | ")}`);
  }
});

test("interrupteur = systeme (avec accents, majuscules, retour a la ligne) : node du PATH malgre un v22 present", () => {
  const nvm = ["v22.22.1"];
  const versions = { [binNvm("v22.22.1")]: "v22.22.1" };
  for (const contenu of ["systeme", "Système\n", "  SYSTEME  "]) {
    const r = resoudreNodeMoteur(decor({ nvm, versions, fichiers: { "/espace/moteur-node.conf": contenu } }));
    assert.equal(r.mode, "systeme", JSON.stringify(contenu));
    assert.equal(r.source, "interrupteur");
  }
});

test("interrupteur = v22 : resolution normale", () => {
  const nvm = ["v22.22.1"];
  const r = resoudreNodeMoteur(decor({ nvm, versions: { [binNvm("v22.22.1")]: "v22.22.1" }, fichiers: { "/espace/moteur-node.conf": "v22\n" } }));
  assert.equal(r.mode, "v22");
  assert.equal(r.source, "nvm");
});

test("interrupteur au contenu inconnu ou illisible : node du PATH, et c'est dit", () => {
  const nvm = ["v22.22.1"];
  const versions = { [binNvm("v22.22.1")]: "v22.22.1" };
  const inconnu = resoudreNodeMoteur(decor({ nvm, versions, fichiers: { "/espace/moteur-node.conf": "banane" } }));
  assert.equal(inconnu.mode, "systeme");
  assert.ok(inconnu.messages.some((m) => /contenu inconnu/.test(m)));
  const illisible = resoudreNodeMoteur(decor({ nvm, versions, illisibles: ["/espace/moteur-node.conf"] }));
  assert.equal(illisible.mode, "systeme");
  assert.ok(illisible.messages.some((m) => /illisible \(EACCES\)/.test(m)));
});

test("interrupteur absent : v22 si present", () => {
  const nvm = ["v22.22.1"];
  const r = resoudreNodeMoteur(decor({ nvm, versions: { [binNvm("v22.22.1")]: "v22.22.1" } }));
  assert.equal(r.mode, "v22");
  assert.equal(r.messages.length, 0);
});

// ---- EMPLACEMENTS FIXES (portage macOS v1, lot 3 - spec Jarvis du 22/09/2026).
// nvm reste prioritaire ; ces emplacements viennent APRES nvm, AVANT le repli PATH.

test("(a) Homebrew >= 22 choisi quand nvm n'a rien", () => {
  const r = resoudreNodeMoteur(decor({ versions: { [HOMEBREW]: "v22.5.0" } }));
  assert.equal(r.mode, "v22");
  assert.equal(r.source, "homebrew");
  assert.equal(r.bin, HOMEBREW);
  assert.equal(r.version, "v22.5.0");
});

test("(b) Homebrew present mais < 22 : ecarte AVEC message, repli PATH", () => {
  const r = resoudreNodeMoteur(decor({ versions: { [HOMEBREW]: "v20.1.0" } }));
  assert.equal(r.mode, "systeme");
  assert.equal(r.source, "aucun-node-22");
  assert.ok(
    r.messages.some((m) => m.includes(HOMEBREW) && /v20\.1\.0 < 22/.test(m)),
    r.messages.join(" | ")
  );
});

test("(c) rien de tout ca : repli PATH inchange (aucune origine fixe ne fuite)", () => {
  const r = resoudreNodeMoteur(decor({}));
  assert.equal(r.mode, "systeme");
  assert.equal(r.source, "aucun-node-22");
  assert.equal(r.bin, null);
});

test("(d) nvm PRIORITAIRE sur Homebrew quand les deux existent (meme si Homebrew est plus haut)", () => {
  const nvm = ["v22.22.1"];
  const r = resoudreNodeMoteur(
    decor({ nvm, versions: { [binNvm("v22.22.1")]: "v22.22.1", [HOMEBREW]: "v24.0.0" } })
  );
  assert.equal(r.source, "nvm");
  assert.equal(r.bin, binNvm("v22.22.1"));
});

test("volta et fnm couverts ; ordre homebrew > usr-local > volta > fnm ; fnm trie par version", () => {
  const rv = resoudreNodeMoteur(decor({ versions: { [VOLTA]: "v22.3.0" } }));
  assert.equal(rv.source, "volta");
  assert.equal(rv.bin, VOLTA);

  const ru = resoudreNodeMoteur(decor({ versions: { [USRLOCAL]: "v22.2.0" } }));
  assert.equal(ru.source, "fixe");
  assert.equal(ru.bin, USRLOCAL);

  // fnm : la plus haute version installee
  const rf = resoudreNodeMoteur(
    decor({ fnm: ["v22.5.0", "v22.10.0"], versions: { [binFnm("v22.5.0")]: "v22.5.0", [binFnm("v22.10.0")]: "v22.10.0" } })
  );
  assert.equal(rf.source, "fnm");
  assert.equal(rf.bin, binFnm("v22.10.0"));

  // ordre : Homebrew gagne sur Volta quand les deux sont >= 22
  const ro = resoudreNodeMoteur(decor({ versions: { [HOMEBREW]: "v22.1.0", [VOLTA]: "v24.0.0" } }));
  assert.equal(ro.source, "homebrew");
});
