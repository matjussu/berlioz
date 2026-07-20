// Actions de jardinage. SEPARE du diagnostic, et volontairement pauvre.
//
// Trois protections empilees, de la plus forte a la plus faible :
//
// 1. AUCUNE SUPPRESSION N'EXISTE. Ce module n'expose pas de primitive
//    d'effacement - pas meme derriere un drapeau. On ne peut pas mal
//    utiliser ce qui n'existe pas. La memoire est l'actif le plus precieux
//    d'un agent et une suppression est irreversible.
// 2. CHEMINS PROTEGES : toute action passe par assertWritable, avec la
//    zone d'ecriture autorisee. Nos memoires de production (~/.claude,
//    ~/CLAUDE.md, ~/projets/.claude, ~/veille-x, RidKod/marketing,
//    ~/obsidian-vault) sont inviolables - un outil de nettoyage lache
//    dessus serait le pire incident possible.
// 3. UNE ACTION A LA FOIS, sur demande explicite. Le diagnostic ne
//    declenche jamais rien : il propose, l'utilisateur valide.
//
// REFROIDIR PLUTOT QUE SUPPRIMER : l'archivage deplace la note dans
// _archive/ ; elle reste lisible et restaurable.

import fs from "node:fs";
import path from "node:path";
import { assertWritable, isProtected } from "../import/safety.mjs";

export const ACTIONS = ["archiver", "restaurer", "reparer-lien"];

function gardeChemin(cible, { writeRoot, emit }) {
  // double barriere : zone autorisee ET chemins proteges (assertWritable
  // verifie les deux, on re-teste isProtected pour un message dedie)
  if (isProtected(cible)) {
    emit?.("security.memory-protected", {
      cible,
      message:
        "jardinage refuse : ce chemin est une memoire de production. " +
        "Aucune action n'a ete effectuee.",
    });
    throw new Error(
      `jardinage refuse : "${cible}" est une memoire de production protegee`
    );
  }
  assertWritable(cible, { writeRoot, emit });
  return cible;
}

/**
 * Archive une note : la deplace dans _archive/ en conservant son chemin
 * relatif. RIEN n'est perdu, la note reste lisible et restaurable.
 */
export function archiver(fichier, { memoryDir, writeRoot, emit }) {
  gardeChemin(fichier, { writeRoot, emit });
  gardeChemin(memoryDir, { writeRoot, emit });
  if (!fs.existsSync(fichier)) throw new Error(`note introuvable: ${fichier}`);

  const rel = path.relative(memoryDir, fichier);
  const dest = path.join(memoryDir, "_archive", rel);
  gardeChemin(dest, { writeRoot, emit });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (fs.existsSync(dest)) throw new Error(`deja archive: ${dest}`);

  fs.renameSync(fichier, dest);
  emit?.("memory.archive", {
    source: fichier,
    destination: dest,
    reversible: true,
    message: "note archivee (deplacee, PAS supprimee) - restaurable",
  });
  return { archive: dest, source: fichier, reversible: true };
}

/** Restaure une note archivee a sa place d'origine. */
export function restaurer(fichierArchive, { memoryDir, writeRoot, emit }) {
  gardeChemin(fichierArchive, { writeRoot, emit });
  if (!fs.existsSync(fichierArchive))
    throw new Error(`archive introuvable: ${fichierArchive}`);
  const rel = path.relative(path.join(memoryDir, "_archive"), fichierArchive);
  const dest = path.join(memoryDir, rel);
  gardeChemin(dest, { writeRoot, emit });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.renameSync(fichierArchive, dest);
  emit?.("memory.restore", { source: fichierArchive, destination: dest });
  return { restaure: dest };
}

/**
 * Repare un lien casse en le remplacant par une cible existante. Le
 * remplacement est EXPLICITE : l'outil ne devine jamais quelle cible etait
 * voulue, l'appelant la fournit.
 */
export function reparerLien(fichier, { ancien, nouveau, writeRoot, emit }) {
  gardeChemin(fichier, { writeRoot, emit });
  if (!ancien || !nouveau) throw new Error("ancien et nouveau lien requis");
  const raw = fs.readFileSync(fichier, "utf8");
  const cible = `[[${ancien}]]`;
  if (!raw.includes(`[[${ancien}`)) throw new Error(`lien absent: ${ancien}`);
  const out = raw.replaceAll(`[[${ancien}]]`, `[[${nouveau}]]`);
  fs.writeFileSync(fichier, out);
  emit?.("memory.link-fixed", { fichier, ancien, nouveau });
  return { fichier, ancien, nouveau, remplacements: raw.split(cible).length - 1 };
}

/**
 * Applique UNE proposition, sur demande explicite. Toute action inconnue
 * est refusee - notamment "supprimer", qui n'existe pas.
 */
export function appliquer(action, params, ctx) {
  if (!ACTIONS.includes(action)) {
    throw new Error(
      `action inconnue ou interdite: "${action}". Actions possibles : ${ACTIONS.join(", ")}. ` +
        `La suppression n'existe pas dans cet outil - on refroidit, on n'efface pas.`
    );
  }
  if (action === "archiver") return archiver(params.fichier, ctx);
  if (action === "restaurer") return restaurer(params.fichier, ctx);
  return reparerLien(params.fichier, { ...params, ...ctx });
}
