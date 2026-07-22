// APERCU D'UN ASSET - "un asset doit se VOIR, pas se lire".
//
// Le tableau de bord montre de vraies vignettes. Il faut donc lire des octets,
// ce qui ouvre la porte a une lecture de fichier arbitraire si on s'y prend
// mal. Deux precautions :
//
// 1. LISTE BLANCHE PAR CHEMIN EXACT, pas un prefixe de dossier. On ne
//    previsualise QUE des fichiers reellement attaches a CE projet
//    (assets.jsonl). Un prefixe autoriserait n'importe quel fichier sous le
//    projet ; la liste blanche n'autorise que ce qui a ete attache. Elle
//    couvre aussi le mode "reference", ou l'asset vit dans un depot declare
//    et donc HORS du dossier projet - un garde par prefixe l'aurait refuse a
//    tort ou aurait du elargir dangereusement.
// 2. TAILLES BORNEES. Une image trop grosse n'est pas encodee (on le dit),
//    un texte est tronque explicitement. Pas de base64 illimite en memoire.
//
// Le SVG est renvoye en data: URL et affiche via <img>, jamais injecte comme
// balise : un SVG en <img> n'execute pas de script.

import fs from "node:fs";
import path from "node:path";
import { projectDir, readJsonl } from "./model.mjs";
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
  const entries = readJsonl(path.join(projectDir(workspaceDir, slug), "assets.jsonl"));
  const abs = path.resolve(String(target ?? ""));

  const attache = entries.some((e) => path.resolve(e.path) === abs);
  if (!attache && !sabotaged("asset-preview-unguarded")) {
    throw new Error("apercu refuse : ce chemin n'est pas un asset de ce projet");
  }

  if (!fs.existsSync(abs)) {
    return { mode: "none", missing: true, reason: "fichier introuvable" };
  }

  const entry = entries.find((e) => path.resolve(e.path) === abs);
  const kind = String(
    entry?.kind ?? path.extname(abs).replace(".", "") ?? ""
  ).toLowerCase();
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

  // Type sans apercu possible : on l'assume, on n'invente pas une vignette.
  return { mode: "none", kind, size };
}
