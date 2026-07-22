// Assets produits par les agents : captures de verification, exports,
// rapports. Aujourd'hui ils se perdent dans des dossiers temporaires ou des
// messages Telegram ; c'est une perte reelle de valeur produite.
//
// Regle de la spec : REFERENCER si le fichier vit deja dans un depot lie
// (pas de duplication), COPIER sinon (sinon il disparait avec /tmp).

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { projectDir, appendJsonl, readJsonl } from "./model.mjs";
import { assertWritable } from "../import/safety.mjs";
import { sabotaged } from "../sabotage.mjs";

/**
 * Provenance d'un artefact : ensemble FERME. Absent = natif Roster (vrai
 * pour tout l'existant). "importee" = section avant-Roster d'un projet
 * adopte. Une valeur inconnue serait stockee puis ignoree par l'affichage,
 * un reglage mort : on refuse a l'entree.
 */
export function validateProvenance(provenance) {
  if (provenance !== undefined && provenance !== null && provenance !== "importee")
    throw new Error(`provenance inconnue: ${provenance} (attendu "importee" ou rien)`);
  return provenance ?? undefined;
}

/**
 * L'etiquette, soumise au levier de falsification : sous
 * import-etiquette-perdue elle est JETEE a l'ecriture - c'est la garantie
 * "l'etiquette ne se perd pas en silence" qui doit rougir.
 */
export function provenanceEntry(provenance) {
  const p = validateProvenance(provenance);
  return p && !sabotaged("import-etiquette-perdue") ? { provenance: p } : {};
}

function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

/**
 * Rattache un fichier a un projet.
 * @returns {{mode: "reference"|"copy", path: string, entry: object}}
 */
export function attachAsset(
  workspaceDir,
  slug,
  { source, agent, order_id, kind, label, provenance, repos = [], emit }
) {
  validateProvenance(provenance);
  const abs = path.resolve(source);
  if (!fs.existsSync(abs)) throw new Error(`asset introuvable: ${source}`);
  const st = fs.statSync(abs);
  if (!st.isFile()) throw new Error(`asset non-fichier: ${source}`);

  const dir = projectDir(workspaceDir, slug);
  if (!fs.existsSync(dir)) throw new Error(`projet inconnu: ${slug}`);

  // dans un depot lie -> on REFERENCE (le fichier est deja durable et
  // versionne, le copier creerait une divergence silencieuse)
  const inRepo = repos.some((r) => isInside(abs, path.resolve(r)));
  let mode, storedPath;
  if (inRepo) {
    mode = "reference";
    storedPath = abs;
  } else {
    mode = "copy";
    const hash = crypto.createHash("sha256").update(abs).digest("hex").slice(0, 8);
    const base = `${hash}-${path.basename(abs)}`;
    const dest = path.join(dir, "assets", base);
    assertWritable(dest, { writeRoot: workspaceDir, emit });
    fs.copyFileSync(abs, dest);
    storedPath = dest;
  }

  const entry = {
    id: crypto.randomUUID(),
    label: label ?? path.basename(abs),
    kind: kind ?? (path.extname(abs).replace(".", "") || "file"),
    mode,
    path: storedPath,
    origin_path: abs,
    agent: agent ?? null,
    order_id: order_id ?? null,
    bytes: st.size,
    attached_at: new Date().toISOString(),
    ...provenanceEntry(provenance),
  };
  appendJsonl(path.join(dir, "assets.jsonl"), entry);
  return { mode, path: storedPath, entry };
}

/**
 * Liste les assets en signalant ceux dont le fichier a disparu. Un asset
 * mort affiche comme vivant serait un mensonge de plus dans une vue dont
 * l'interet est justement d'etre croyable.
 */
export function listAssets(workspaceDir, slug) {
  const entries = readJsonl(path.join(projectDir(workspaceDir, slug), "assets.jsonl"));
  return entries.map((e) => ({ ...e, missing: !fs.existsSync(e.path) }));
}
