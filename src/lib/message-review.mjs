// FORMATAGE DU MESSAGE DE REVIEW envoye a l'agent (lot 1c). Fonction PURE, testee.
// Format de reference (decision Matteo) : chemin relatif + N remarques, chacune avec
// passage exact + contexte + remarque. L'ancre pour l'agent = passage + contexte, jamais
// les offsets. Regle 11 : aucun emoji ni tiret long, y compris ici.

/**
 * @param {string} cheminRelatif  chemin du fichier relatif a la racine du projet
 * @param {Array<{ passage: string, contexte: string, remarque: string }>} remarques
 * @returns {string}
 */
export function formaterMessageReview(cheminRelatif, remarques) {
  const liste = Array.isArray(remarques) ? remarques : [];
  const n = liste.length;
  const tete = `Review du fichier ${cheminRelatif} (${n} remarque${n > 1 ? "s" : ""}). Modifie directement le fichier.`;
  const corps = liste
    .map(
      (r, i) =>
        `${i + 1}) Passage : "${r.passage}"\n` +
        `   Contexte : "${r.contexte}"\n` +
        `   Remarque : ${r.remarque}`,
    )
    .join("\n");
  return corps ? tete + "\n" + corps : tete;
}
