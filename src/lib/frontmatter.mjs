// SPLIT-OFF DU FRONTMATTER (lot 1a, decision Matteo Q3 : frontmatter cache).
//
// Mesure Phase 0 (docs/CONCEPTION-editeur-md-review.md, plate-gate) : donne un
// frontmatter YAML a Plate et il en DETRUIT la structure - le `---` d'ouverture
// devient un `***` (thematic break) et le YAML est parse comme du Markdown. A la
// sauvegarde (lot 2) cela corromprait le frontmatter. La mitigation MESUREE
// (octet pour octet sur 8 fichiers a frontmatter, dont un doc projet) est le
// split-off : on detache le bloc de tete AVANT de donner le corps a l'editeur, on
// le conserve VERBATIM, et on le re-prefixe tel quel a la sauvegarde. Le
// frontmatter n'entre jamais dans Plate, il ne peut donc pas etre mute.
//
// remark-frontmatter DANS Plate a ete ECARTE : mesure = ne preserve pas le bloc
// (fmLead=non sur 8/8). Le split-off est la seule mitigation qui tient.

// Un bloc frontmatter est un `---` en TOUT DEBUT de fichier, jusqu'au `---` de
// fermeture sur sa propre ligne. `[\s\S]*?` non-gourmand = on s'arrete a la
// PREMIERE fermeture. La capture 1 inclut le delimiteur de fermeture et son saut
// de ligne (s'il existe) ; la capture 2 est le corps. Un `---` de tete SANS
// fermeture (une regle horizontale) ne matche pas : ce n'est pas un frontmatter.
const FRONTMATTER = /^(---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$))([\s\S]*)$/;

/**
 * Detache un frontmatter YAML de tete. Partition stricte : frontmatter + body
 * reconstitue l'entree OCTET POUR OCTET.
 * @param {string} md
 * @returns {{ frontmatter: string, body: string }}
 */
export function splitFrontmatter(md) {
  const s = String(md ?? "");
  const m = s.match(FRONTMATTER);
  if (!m) return { frontmatter: "", body: s };
  return { frontmatter: m[1], body: m[2] };
}

/**
 * Re-prefixe le frontmatter conserve verbatim. reattach(split(x)) === x.
 * @param {string} frontmatter
 * @param {string} body
 * @returns {string}
 */
export function reattachFrontmatter(frontmatter, body) {
  return (frontmatter ?? "") + (body ?? "");
}
