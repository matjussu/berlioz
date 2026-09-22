// LE NODE DU MOTEUR : quel binaire lance le superviseur (ordre 2026-09-15-1243).
//
// CE QUI SE PASSAIT (mesures du 15/09). L'app lance le moteur par
// `wsl.exe -e bash -lc "cd ~/projets/berlioz && exec node sidecar/src/dev-bridge.mjs"`.
// Un `bash -lc` lit ~/.profile, qui ne charge pas nvm : `node` y est
// /usr/bin/node v20.20.2. Le pont, le superviseur, les agents (fork) et tout ce
// qui resout `node` par le PATH tournaient donc en v20, alors que les outils
// installes sous nvm (v22.22.1) en ont besoin : qmd charge un module natif
// compile pour l'ABI 127 (Node 22) et plante sous v20, en http comme en stdio ;
// mcp-proxy n'existe que dans le bin de nvm. Resultat : aucun demon partage en
// prod, et l'agent jarvis sans qmd.
//
// CE QUE CE MODULE DECIDE. Le pont reste sur le node de l'app (on ne touche ni
// la commande ni l'exe). Il lance le superviseur avec un node >= 22 en chemin
// ABSOLU, et met son dossier bin EN TETE du PATH transmis : tout ce que le
// moteur lance ensuite par `node` ou `#!/usr/bin/env node` suit.
//
// ORDRE DE DECISION, et ce qui est DIT a chaque etape (jamais un repli muet) :
//   1. l'interrupteur `<espace>/moteur-node.conf` : `systeme` ramene le node du
//      PATH (le retour arriere rapide, sans geste git). Un contenu INCONNU ou un
//      fichier ILLISIBLE ramene aussi le node du PATH, et le message le dit :
//      ce fichier n'existe que pour revenir en arriere, et le node du PATH est
//      le dernier etat connu de la prod. `v22` (ou l'absence de fichier) laisse
//      la resolution normale ;
//   2. la surcharge BERLIOZ_NODE_BIN : prise si elle est absolue, presente et
//      >= 22 ; sinon REFUSEE, le refus est dit, et la resolution continue ;
//   3. la plus haute version sous ~/.nvm/versions/node dont `--version` rend
//      >= 22 ; un candidat dont `--version` echoue ou rend autre chose est
//      ecarte, et dit ;
//   4. rien de tout cela : le node du PATH, comme avant, et c'est dit.
//
// PUR PAR INJECTION : les lectures de disque et l'appel a `--version` sont des
// parametres, pour que node:test couvre chaque branche (node-moteur.test.mjs).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { sabotaged } from "./sabotage.mjs";

export const MAJEURE_MIN = 22;
export const FICHIER_INTERRUPTEUR = "moteur-node.conf";

/** `v22.22.1` -> { majeure: 22, texte } ; tout autre texte -> null. */
export function parserVersion(texte) {
  const m = String(texte ?? "").trim().match(/^v(\d+)\.(\d+)\.(\d+)$/);
  return m ? { majeure: Number(m[1]), mineure: Number(m[2]), correctif: Number(m[3]), texte: m[0] } : null;
}

/** La version d'un binaire node, par `--version` (3 s au plus), ou null. */
export function lireVersion(bin) {
  try {
    return parserVersion(execFileSync(bin, ["--version"], { encoding: "utf8", timeout: 3000, stdio: ["ignore", "pipe", "ignore"] }));
  } catch {
    return null;
  }
}

const normaliser = (t) => String(t).trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * @returns {{ mode: "v22"|"systeme", source: "interrupteur"|"surcharge"|"nvm"|"aucun-node-22",
 *   bin: string|null, dossierBin: string|null, version: string|null, messages: string[] }}
 *   `bin` null = le node du PATH (comportement d'avant).
 */
export function resoudreNodeMoteur({
  env = process.env,
  home = os.homedir(),
  espace = env.ROSTER_WORKSPACE || path.join(home, "AgentDesk"),
  lireFichier = (p) => fs.readFileSync(p, "utf8"),
  existe = (p) => fs.existsSync(p),
  listerDossier = (p) => fs.readdirSync(p),
  versionDe = lireVersion,
  // sabotage node-moteur-sans-verification : le premier candidat nvm est pris
  // sans lire sa version, donc sans verifier qu'il est >= 22.
  sansVerification = sabotaged("node-moteur-sans-verification"),
} = {}) {
  const messages = [];
  const systeme = (source) => ({ mode: "systeme", source, bin: null, dossierBin: null, version: null, messages });
  const v22 = (source, bin, version) => ({ mode: "v22", source, bin, dossierBin: path.dirname(bin), version, messages });

  // 1. L'interrupteur.
  const interrupteur = path.join(espace, FICHIER_INTERRUPTEUR);
  if (existe(interrupteur)) {
    let contenu;
    try {
      contenu = lireFichier(interrupteur);
    } catch (e) {
      messages.push(`interrupteur ${interrupteur} illisible (${e?.code ?? e?.message ?? e}) : node du PATH`);
      return systeme("interrupteur");
    }
    const valeur = normaliser(contenu);
    if (valeur === "systeme") {
      messages.push(`interrupteur ${interrupteur} = systeme : node du PATH`);
      return systeme("interrupteur");
    }
    if (valeur !== "v22") {
      messages.push(`interrupteur ${interrupteur} au contenu inconnu (${JSON.stringify(String(contenu).trim().slice(0, 40))}) : node du PATH`);
      return systeme("interrupteur");
    }
    messages.push(`interrupteur ${interrupteur} = v22 : resolution normale`);
  }

  // 2. La surcharge.
  const surcharge = env.BERLIOZ_NODE_BIN;
  if (surcharge) {
    let refus = null;
    let version = null;
    if (!path.isAbsolute(surcharge)) refus = "chemin non absolu";
    else if (!existe(surcharge)) refus = "fichier absent";
    else if (!(version = versionDe(surcharge))) refus = "--version illisible";
    else if (version.majeure < MAJEURE_MIN) refus = `version ${version.texte} < ${MAJEURE_MIN}`;
    if (!refus) return v22("surcharge", surcharge, version.texte);
    messages.push(`surcharge BERLIOZ_NODE_BIN=${surcharge} refusee (${refus})`);
  }

  // 3. nvm, de la plus haute version a la plus basse.
  const racine = path.join(home, ".nvm", "versions", "node");
  let entrees = [];
  try {
    entrees = listerDossier(racine);
  } catch {
    entrees = [];
  }
  const candidats = entrees
    .map((e) => ({ e, v: parserVersion(e) }))
    .filter((c) => c.v)
    .sort((a, b) => b.v.majeure - a.v.majeure || b.v.mineure - a.v.mineure || b.v.correctif - a.v.correctif);
  for (const { e } of candidats) {
    const bin = path.join(racine, e, "bin", "node");
    if (!existe(bin)) {
      messages.push(`${bin} absent : ecarte`);
      continue;
    }
    if (sansVerification) return v22("nvm", bin, e);
    const version = versionDe(bin);
    if (!version) {
      messages.push(`${bin} : --version illisible, ecarte`);
      continue;
    }
    if (version.majeure < MAJEURE_MIN) {
      messages.push(`${bin} : ${version.texte} < ${MAJEURE_MIN}, ecarte`);
      continue;
    }
    return v22("nvm", bin, version.texte);
  }

  // 3bis. EMPLACEMENTS FIXES (portage macOS v1, lot 3 - spec Jarvis du 22/09/2026).
  // nvm reste PRIORITAIRE (etape 3) ; ici les gestionnaires/emplacements que macOS
  // utilise et que nvm ne couvre pas. Meme filtre MAJEURE_MIN, memes messages, meme
  // forme de retour (v22), avec une origine nommee. Sur le PC de prod, nvm resout
  // (v22.22.1, mesure) et cette etape n'est JAMAIS atteinte -> aucun changement
  // observable Linux/WSL.
  const essayerFixe = (bin, origine) => {
    if (!existe(bin)) {
      messages.push(`${bin} absent : ecarte`);
      return null;
    }
    const version = versionDe(bin);
    if (!version) {
      messages.push(`${bin} : --version illisible, ecarte`);
      return null;
    }
    if (version.majeure < MAJEURE_MIN) {
      messages.push(`${bin} : ${version.texte} < ${MAJEURE_MIN}, ecarte`);
      return null;
    }
    return v22(origine, bin, version.texte);
  };
  for (const [bin, origine] of [
    ["/opt/homebrew/bin/node", "homebrew"], // Homebrew, Apple Silicon
    ["/usr/local/bin/node", "fixe"], // Homebrew Intel ou install manuelle
    [path.join(home, ".volta", "bin", "node"), "volta"],
  ]) {
    const r = essayerFixe(bin, origine);
    if (r) return r;
  }
  // fnm : ~/.local/share/fnm/node-versions/<version>/installation/bin/node, meme
  // tri par version (de la plus haute a la plus basse) que nvm.
  const racineFnm = path.join(home, ".local", "share", "fnm", "node-versions");
  let entreesFnm = [];
  try {
    entreesFnm = listerDossier(racineFnm);
  } catch {
    entreesFnm = [];
  }
  const candidatsFnm = entreesFnm
    .map((e) => ({ e, v: parserVersion(e) }))
    .filter((c) => c.v)
    .sort((a, b) => b.v.majeure - a.v.majeure || b.v.mineure - a.v.mineure || b.v.correctif - a.v.correctif);
  for (const { e } of candidatsFnm) {
    const r = essayerFixe(path.join(racineFnm, e, "installation", "bin", "node"), "fnm");
    if (r) return r;
  }

  // 4. Rien : le node du PATH, comme avant.
  messages.push(`aucun node >= ${MAJEURE_MIN} trouve (surcharge, nvm ${racine}, emplacements fixes homebrew/volta/fnm) : node du PATH`);
  return systeme("aucun-node-22");
}
