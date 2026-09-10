// APERCU D'UN ASSET - "un asset doit se VOIR, pas se lire".
//
// Le tableau de bord montre de vraies vignettes. Il faut donc lire des octets,
// ce qui ouvre la porte a une lecture de fichier arbitraire si on s'y prend
// mal. Deux precautions :
//
// 1. LISTE BLANCHE : on ne previsualise QUE ce que le SCAN du projet surface
//    (scan.estAssetScanne) - un document, sous la racine, hors dossier
//    technique, et pas un lien symbolique. Ce n'est pas un garde par prefixe de
//    dossier (qui autoriserait n'importe quel fichier sous le projet) : c'est la
//    regle EXACTE du scan, verifiee point par point, donc l'ensemble
//    previsualisable est exactement l'ensemble affiche.
// 2. TAILLES BORNEES. Une image trop grosse n'est pas encodee (on le dit),
//    un texte est tronque explicitement. Pas de base64 illimite en memoire.
//
// Le SVG est renvoye en data: URL et affiche via <img>, jamais injecte comme
// balise : un SVG en <img> n'execute pas de script.
//
// FALSIFICATION (regle 9) : asset-preview-unguarded court-circuite la liste
// blanche - n'importe quel fichier devient previsualisable. La garde doit
// rougir.

import fs from "node:fs";
import path from "node:path";
import { readProject, racineProjet } from "./model.mjs";
import { cheminScannable, estAssetScanne } from "./scan.mjs";
import { empreinte } from "./empreinte.mjs";
// L'extraction Office vit dans apercu.mjs, elle n'est pas redite ici : la
// vignette et l'apercu plein-ecran doivent montrer le MEME texte, et deux
// extractions du meme format finiraient un jour par diverger.
import { KINDS_OOXML, texteOffice } from "./apercu.mjs";
import { sabotaged } from "../sabotage.mjs";

const MAX_IMAGE_BYTES = 512 * 1024;
const MAX_TEXT_CHARS = 2000;

const MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
};
const TEXT_KINDS = new Set(["md", "txt", "json", "csv", "log", "yml", "yaml", "diff", "patch"]);

export function previewAsset(workspaceDir, slug, target) {
  const racine = racineProjet(readProject(workspaceDir, slug));
  const abs = path.resolve(String(target ?? ""));

  // CAS GRACIEUX : un asset a un emplacement valide, mais disparu depuis le scan
  // (course entre le rendu et l'apercu). On le dit introuvable - il ETAIT un
  // asset, ce n'est pas un chemin illegitime. Aucune lecture n'a lieu.
  if (cheminScannable(racine, abs) && !fs.existsSync(abs)) {
    return { mode: "none", missing: true, reason: "fichier introuvable" };
  }

  // LISTE BLANCHE : le chemin doit etre un asset que le scan surface EFFECTIVEMENT
  // (vrai fichier, pas un lien, sous la racine, hors dossier technique, un
  // document). Sous asset-preview-unguarded, la garde saute (la falsification).
  if (!estAssetScanne(racine, abs) && !sabotaged("asset-preview-unguarded")) {
    throw new Error("apercu refuse : ce chemin n'est pas un asset de ce projet");
  }

  const kind = path.extname(abs).replace(".", "").toLowerCase();
  const size = fs.statSync(abs).size;

  if (MIME[kind]) {
    if (size > MAX_IMAGE_BYTES) {
      // On ne fabrique pas d'apercu : on dit pourquoi il n'y en a pas.
      return { mode: "none", kind, size, too_large: true, reason: "image trop lourde" };
    }
    const b64 = fs.readFileSync(abs).toString("base64");
    return { mode: "image", kind, size, data_url: `data:${MIME[kind]};base64,${b64}` };
  }

  if (TEXT_KINDS.has(kind)) {
    const raw = fs.readFileSync(abs, "utf8");
    return {
      mode: "text",
      kind,
      size,
      text: raw.slice(0, MAX_TEXT_CHARS),
      truncated: raw.length > MAX_TEXT_CHARS,
    };
  }

  // VIGNETTE DES DOCUMENTS OFFICE (ordre 2026-09-10-1908, defaut 2). ADDITION,
  // pas restauration : mesure du 10/09, le meme decor rejoue sur 0fb3459 et sur
  // 4beec75 rendait une pastille seule des DEUX cotes pour docx/pptx, et le
  // `git diff` de ce fichier entre les deux revisions est VIDE. Ces types
  // n'avaient jamais de vignette ; ils en ont une depuis cet ordre.
  //
  // Le texte vient de l'extraction deja livree (projects/apercu.mjs), donc
  // aucune dependance nouvelle, et il passe par le MEME plafond que les autres
  // textes - la vignette reste une vignette. Un document illisible ou sans
  // texte rend `null` et la carte retombe sur sa pastille, comme avant : on
  // n'invente pas une vignette, c'est la regle de ce fichier depuis toujours.
  if (KINDS_OOXML.has(kind)) {
    const texte = texteOffice(abs, kind);
    if (texte !== null) {
      return {
        mode: "text",
        kind,
        size,
        text: texte.slice(0, MAX_TEXT_CHARS),
        truncated: texte.length > MAX_TEXT_CHARS,
      };
    }
  }

  // Type sans apercu possible (pdf, images trop lourdes...) : on l'assume, on
  // n'invente pas une vignette.
  return { mode: "none", kind, size };
}

// LECTURE PLEIN-TEXTE (lot 1a). La vue Document a besoin du CONTENU COMPLET :
// l'apercu ci-dessus plafonne a MAX_TEXT_CHARS (2000) et ne convient donc ni au
// rendu d'un document, ni a la relecture pour un diff (lot 1c). Ce verbe est
// ADDITIF et LECTURE SEULE, avec EXACTEMENT les memes gardes que previewAsset
// (liste blanche du scan point par point, introuvable gracieux). previewAsset et
// son plafond ne sont pas touches.
//
// FALSIFICATION (regle 9) : asset-read-unguarded court-circuite la liste blanche.
// Sous ce levier, un fichier texte hors liste blanche (par ex. un .md hors racine)
// devient lisible en plein-texte. La garde doit rougir.
export function readAsset(workspaceDir, slug, target) {
  const racine = racineProjet(readProject(workspaceDir, slug));
  const abs = path.resolve(String(target ?? ""));

  // CAS GRACIEUX identique a l'apercu : emplacement valide mais disparu.
  if (cheminScannable(racine, abs) && !fs.existsSync(abs)) {
    return { mode: "none", missing: true, reason: "fichier introuvable" };
  }

  // LISTE BLANCHE (meme regle exacte que l'apercu). Rougit sous asset-read-unguarded.
  if (!estAssetScanne(racine, abs) && !sabotaged("asset-read-unguarded")) {
    throw new Error("lecture refusee : ce chemin n'est pas un asset de ce projet");
  }

  const kind = path.extname(abs).replace(".", "").toLowerCase();
  const size = fs.statSync(abs).size;

  // La vue Document ne rend que du texte ; un binaire n'a pas de contenu a lire.
  if (!TEXT_KINDS.has(kind)) {
    return { mode: "none", kind, size, reason: "type non textuel" };
  }

  // Contenu COMPLET, sans troncature (c'est la difference avec l'apercu).
  // AJOUT ADDITIF (lot 2a) : `hash` = empreinte du buffer BRUT, la MEME que celle
  // que `project.asset.write` comparera au disque (baseHash du conflit) et que le
  // watcher comparera pour l'origine. On lit le buffer UNE fois (octets -> hash),
  // le texte en derive. Les appelants 1a/1c/1d ignorent le champ, inchanges.
  const buf = fs.readFileSync(abs);
  return { mode: "text", kind, size, text: buf.toString("utf8"), hash: empreinte(buf) };
}
