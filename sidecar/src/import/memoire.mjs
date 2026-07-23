// Localisation des MAGASINS DE MEMOIRE d'un setup Claude Code.
//
// Sonde du 23/07 (docs/CONCEPTION-memoire-agent.md) : une memoire d'agent ne
// vit pas a un endroit, mais a DEUX, et ce sont des magasins distincts - pas
// des alias l'un de l'autre.
//
//   HARNAIS  ~/.claude/projects/<cwd encode>/memory/
//            C'est celui que Claude Code injecte a chaque session. Mesure :
//            Jarvis 103 notes, Claudette 55, ReadKode-CM 15.
//
//   PROJET   <setup>/.claude/memory/
//            Lu parce que le CLAUDE.md de l'agent lui dit d'y ecrire. Aucune
//            injection automatique. Mesure : Claudette 21, ReadKode-CM 13.
//
// Sur Claudette, les deux magasins n'ont que DEUX noms en commun (MEMORY.md
// et un feedback). Les fondre a plat ecraserait un index par l'autre en
// silence : ils restent donc separes et etiquetes par provenance.
//
// LECTURE SEULE : ce module ne contient aucune primitive d'ecriture.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { realPathDeep } from "./safety.mjs";
import { listNotes } from "../memory/diagnose.mjs";

const HOME = os.homedir();

/**
 * Encodages plausibles d'un chemin de travail en nom de dossier
 * `~/.claude/projects/`.
 *
 * REGLE MESUREE, pas devinee : tout caractere non alphanumerique devient
 * `-`, la casse est conservee. Verifiee sur 8 dossiers de travail reels
 * (`/home/matteo_linux/projets/RidKod/marketing` ->
 * `-home-matteo-linux-projets-RidKod-marketing`), et confirmee a l'envers :
 * aucun des 593 dossiers de `~/.claude/projects` ne contient de `_` ni de `.`.
 *
 * La premiere version de cette fonction ne remplacait que les `/`. Elle
 * rendait un chemin plausible mais FAUX (`-home-matteo_linux`), et donc une
 * memoire silencieusement vide. C'est la verification d'existence ci-dessous
 * qui l'a fait tomber : on ne retient qu'un chemin qui existe reellement.
 * Un encodage devine, lui, aurait fabrique une amnesie sans rien signaler.
 * La variante historique reste proposee : elle ne coute rien et ne peut pas
 * produire de faux positif, puisqu'elle est soumise a la meme verification.
 */
export function encodagesProjet(abs) {
  const base = abs.replace(/\/+$/, "");
  const general = base.replace(/[^a-zA-Z0-9]/g, "-");
  const slashSeul = base.replace(/\//g, "-");
  return general === slashSeul ? [general] : [general, slashSeul];
}

/** Dossier de memoire gere par le harnais pour ce dossier de travail, ou null. */
export function dossierMemoireHarnais(sourceRoot, { home = HOME } = {}) {
  const abs = realPathDeep(sourceRoot);
  for (const nom of encodagesProjet(abs)) {
    const dir = path.join(home, ".claude", "projects", nom, "memory");
    if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) return dir;
  }
  return null;
}

/** Dossier de memoire de convention projet, ou null. */
export function dossierMemoireProjet(sourceRoot) {
  const dir = path.join(realPathDeep(sourceRoot), ".claude", "memory");
  if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) return dir;
  return null;
}

function decrire(origine, dir, racineSource) {
  const notes = listNotes(dir);
  return {
    origine,
    dir,
    notes: notes.length,
    index: fs.existsSync(path.join(dir, "MEMORY.md")),
    // Un magasin hors racine est lu par un accesseur DEDIE, et sa provenance
    // est annoncee dans le rapport : un import qui ramene des fichiers venus
    // d'ailleurs sans le dire serait une surprise.
    dans_la_source: !path.relative(racineSource, dir).startsWith(".."),
  };
}

/**
 * Magasins de memoire d'un setup, du plus significatif au moins.
 *
 * Le magasin HARNAIS vient en premier parce que c'est celui dont la
 * semantique est "injecte a chaque session" : c'est lui qui prendra la racine
 * `memory/` de l'agent importe.
 *
 * Un magasin VIDE n'est pas retourne : il ne represente aucune memoire, et le
 * declarer "repris" gonflerait le rapport d'un artefact creux.
 */
export function magasinsMemoire(sourceRoot, { home = HOME } = {}) {
  const racine = realPathDeep(sourceRoot);
  const out = [];
  const harnais = dossierMemoireHarnais(racine, { home });
  if (harnais) out.push(decrire("harnais", harnais, racine));
  const projet = dossierMemoireProjet(racine);
  if (projet) out.push(decrire("projet", projet, racine));
  return out.filter((m) => m.notes > 0);
}
