// EXTRACTION DU CONTEXTE d'un commentaire (lot 1b). L'ancre envoyee a l'agent (lot
// 1c) = passage cite + contexte, JAMAIS les offsets seuls (decision Matteo). Cette
// fonction PURE derive le contexte (~1-2 lignes autour du passage) depuis le texte
// du bloc source. Testee hermetiquement.

/**
 * Contexte lisible autour d'un passage, dans la limite maxLen.
 * - bloc court (<= maxLen) : le bloc entier.
 * - bloc long : une fenetre centree sur le passage, bornee par des points de
 *   suspension ("...") sur les cotes tronques.
 * - passage introuvable dans le bloc : debut du bloc, tronque.
 * Les espaces sont normalises (le rendu et la selection peuvent introduire des
 * blancs multiples ; l'ancre doit rester stable).
 * @param {string} bloc  texte du bloc/paragraphe source
 * @param {string} passage  texte exact selectionne
 * @param {number} [maxLen]
 * @returns {string}
 */
export function extraireContexte(bloc, passage, maxLen = 240) {
  const s = String(bloc ?? "").replace(/\s+/g, " ").trim();
  const p = String(passage ?? "").replace(/\s+/g, " ").trim();
  if (s.length <= maxLen) return s;
  const i = p ? s.indexOf(p) : -1;
  if (i < 0) return s.slice(0, maxLen).trimEnd() + "...";
  const marge = Math.max(0, Math.floor((maxLen - p.length) / 2));
  const debut = Math.max(0, i - marge);
  const fin = Math.min(s.length, i + p.length + marge);
  return (debut > 0 ? "..." : "") + s.slice(debut, fin).trim() + (fin < s.length ? "..." : "");
}
