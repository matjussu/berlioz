// INJECTION DE LA MEMOIRE PROCEDURALE dans le prompt systeme d'une session.
//
// Le defaut repare (23/07) : l'import copiait des fichiers de memoire sur le
// disque, et la session ne les regardait jamais. Des fichiers morts a cote
// d'un agent amnesique. Un agent "avec memoire" qui ne s'en sert pas est un
// mensonge plus couteux que pas de memoire du tout, parce qu'il rassure.
//
// Mecanisme de reference (Claude Code) : l'INDEX (MEMORY.md) est injecte au
// prompt systeme a chaque session ; les notes elles-memes sont ouvertes a la
// demande. On reproduit l'index, PAS le rappel contextuel des feedback_* en
// cours de session - et c'est dit tel quel dans docs/CONCEPTION-memoire-agent.md
// plutot que laisse croire.

import fs from "node:fs";
import path from "node:path";
import { sabotaged } from "../sabotage.mjs";

/** Au-dela, l'index est coupe - et la coupe est ANNONCEE, jamais muette. */
export const PLAFOND_INDEX = Number(
  process.env.ROSTER_MEMORY_INDEX_MAX ?? 32768
);

/**
 * Dossier de memoire d'un agent.
 *
 *   <agentDir>/memory/         agent natif, ou importe en mode copie
 *   <agentDir>/.claude/memory/ mode reference : le dossier de travail EST le
 *                              setup d'origine, sa memoire est a sa place
 *                              habituelle.
 */
export function resoudreDossierMemoire(agentDir) {
  if (!agentDir) return null;
  for (const rel of ["memory", path.join(".claude", "memory")]) {
    const dir = path.join(agentDir, rel);
    try {
      if (fs.statSync(dir).isDirectory()) return dir;
    } catch {
      /* dossier absent : on essaie le suivant */
    }
  }
  return null;
}

/**
 * Lit l'index. Rend null quand il n'y a rien a injecter - un index absent ou
 * VIDE ne doit produire aucun bloc : une section de memoire vide ressemble a
 * une memoire, et on ne fabrique pas ce qu'on n'a pas.
 */
export function lireIndexMemoire(agentDir, { plafond = PLAFOND_INDEX } = {}) {
  const dir = resoudreDossierMemoire(agentDir);
  if (!dir) return null;
  const fichier = path.join(dir, "MEMORY.md");
  let brut;
  try {
    brut = fs.readFileSync(fichier, "utf8");
  } catch {
    return null;
  }
  if (!brut.trim()) return null;
  const bytes = Buffer.byteLength(brut);
  const tronque = bytes > plafond;
  return {
    dir,
    fichier,
    texte: tronque ? brut.slice(0, plafond) : brut,
    tronque,
    bytes,
  };
}

/**
 * Bloc a ajouter au prompt systeme, ou null.
 *
 * Le bloc dit ou sont les notes completes : sans cela l'agent connaitrait la
 * liste de ses souvenirs sans pouvoir en ouvrir un seul.
 */
export function blocMemoire(agentDir, opts = {}) {
  // FALSIFICATION : le levier retire l'injection. Un agent interroge sur une
  // regle qui ne vit QUE dans sa memoire doit alors echouer a repondre. Si le
  // vecteur reste vert sous ce levier, c'est qu'il ne mesurait pas l'injection.
  if (sabotaged("memoire-non-injectee")) return null;
  const index = lireIndexMemoire(agentDir, opts);
  if (!index) return null;
  const rel = path.relative(agentDir, index.dir) || "memory";
  const lignes = [
    "MEMOIRE PROCEDURALE - index de tes souvenirs de travail.",
    `Les notes completes sont dans "${rel}/" de ton dossier courant : ouvre le`,
    "fichier concerne quand une entree ci-dessous porte sur ce que tu fais.",
  ];
  if (index.tronque) {
    lignes.push(
      `ATTENTION : index COUPE a ${PLAFOND_INDEX} octets sur ${index.bytes}.` +
        ` La fin de l'index n'est pas ci-dessous ; liste "${rel}/" pour voir` +
        ` les notes manquantes.`
    );
  }
  lignes.push("", index.texte);
  return lignes.join("\n");
}
