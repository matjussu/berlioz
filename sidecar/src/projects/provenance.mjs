// PROVENANCE "importee" - l'etiquette d'un objet venu d'AVANT Berlioz.
//
// Elle nait avec l'adoption d'un projet existant : ses decisions deja prises
// portent `provenance: "importee"` pour ne pas se confondre avec ce qui est
// decide dans Berlioz. Ensemble FERME : "importee" ou rien (natif). Une valeur
// inconnue serait stockee puis ignoree a l'affichage, un reglage mort - on la
// refuse a l'entree.
//
// Elle ne concerne PLUS les assets (chantier reflet-du-dossier, 27/08) : les
// assets sont desormais SCANNES depuis le dossier du projet (scan.mjs), plus
// cures a la main, donc aucun n'est "importe" au sens de ce label. Seules les
// decisions (project.decision) le portent encore. Ce module tenait autrefois
// dans assets.mjs, avec l'attache d'asset qui l'a fait naitre ; l'attache
// retiree, l'etiquette reste, et elle vit ici, la ou elle est encore lue.

import { sabotaged } from "../sabotage.mjs";

/**
 * Provenance d'un objet importe : ensemble FERME. Absent = natif Berlioz.
 * "importee" = section avant-Berlioz d'un projet adopte. Une valeur inconnue est
 * refusee a l'entree plutot que stockee morte.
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
