// GARDE DE FIDELITE (lot 2b). Avant d'ENREGISTRER un document edite, on doit etre
// sur que le round-trip Plate ne PERD pas de contenu visible. Mesure Phase 0 lot 2
// (docs/mesures/lot2-phase0) : la config d'edition (list-classic) round-trip 21/24
// docs sans perte, mais 3/24 perdent du texte, cause UNIQUE = un bloc de code fence
// IMBRIQUE dans un item de liste, dont le contenu disparait a la serialisation.
//
// LE BON CRITERE EST LE TEXTE PLAT, PAS LE MARKDOWN BRUT. Comparer le markdown brut
// donnerait de FAUX positifs : un serialiseur reformate toujours (marqueurs de liste
// `-`->`*`, `---`->`***`, echappement `a\_b`, padding des tableaux) sans rien perdre.
// On serialise, on RE-deserialise par le MEME pipeline, et on compare le TEXTE PLAT
// (aplatirTexte du 1c, normalise). Different = du contenu visible serait perdu.
//
// FALSIFIABLE (regle 9) : sur un doc fence-in-list REEL, perteAuRoundTrip rend true
// (la sauvegarde est bloquee). Voir fidelite-md.test.mjs (temoin positif + controle
// negatif sur un doc propre). Le seam window.__fideliteDesarmee cote composant permet
// la red-demo (garde desarmee -> la suite rougit alors que du texte est perdu).
import { MarkdownPlugin } from "@platejs/markdown";
import { aplatirTexte, normaliserPourComparaison } from "./aplatir-texte.mjs";

/**
 * @param {any} editor  editeur Plate portant MarkdownPlugin (react ou core)
 * @param {unknown[]} [valeurExplicite]  valeur Slate a verifier ; defaut = editor.children
 * @returns {boolean} true si le round-trip perd du texte plat (sauvegarde a bloquer)
 */
export function perteAuRoundTrip(editor, valeurExplicite) {
  const api = editor.getApi(MarkdownPlugin).markdown;
  const valeur = valeurExplicite ?? editor.children;
  const md = api.serialize({ value: valeur });
  const reValeur = api.deserialize(md);
  const avant = normaliserPourComparaison(aplatirTexte(valeur));
  const apres = normaliserPourComparaison(aplatirTexte(reValeur));
  return avant !== apres;
}

/** Le markdown du corps (sans frontmatter) de l'etat courant de l'editeur. */
export function serialiserCorps(editor) {
  return editor.getApi(MarkdownPlugin).markdown.serialize();
}
