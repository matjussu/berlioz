// APLATISSEMENT d'une valeur Plate/Slate en texte plat (lot 1c, fix garde-rendu).
// La garde "passage disparu" doit comparer du RENDU contre du RENDU : le passage capte
// vient de editor.api.string (texte rendu, sans syntaxe Markdown), donc on ne peut pas le
// chercher dans le markdown BRUT relu. On deserialise le source par le meme pipeline puis
// on APLATIT ici, et on compare. Fonction PURE testee. On ne strippe JAMAIS le Markdown a
// la main (fragile) : on passe par la deserialisation.

/**
 * Concatene le texte de tous les noeuds. Les blocs de tete sont separes par un saut de
 * ligne (comme editor.api.string sur une selection multi-blocs) ; les feuilles d'un bloc
 * sont concatenees dans l'ordre du document.
 * @param {unknown[]} value
 * @returns {string}
 */
export function aplatirTexte(value) {
  const texteBloc = (n) => {
    let out = "";
    const walk = (m) => {
      if (m && typeof m === "object") {
        if (typeof m.text === "string") out += m.text;
        if (Array.isArray(m.children)) m.children.forEach(walk);
      }
    };
    walk(n);
    return out;
  };
  return (Array.isArray(value) ? value : []).map(texteBloc).join("\n");
}

/**
 * Normalise pour la comparaison de passage : NBSP -> espace, blancs multiples (dont sauts
 * de ligne) -> un espace, trim. Applique aux DEUX cotes de la comparaison.
 * @param {string} t
 * @returns {string}
 */
export function normaliserPourComparaison(t) {
  return String(t ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
}
