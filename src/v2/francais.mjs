// La fenêtre parle anglais, le code et ses commentaires sont en français : un texte écrit par habitude se
// verrait là. Sert à textes.test.mjs (les textes du code) et à etats.mjs (ce que les écrans montrent).
import ts from "typescript";

const LETTRES = /[àâçéèêëîïôùûœ«»]/i;
const DEUX_POINTS = /\S :(?:\s|$)/;
const CHEMIN = /^\/home\/.*\b(?:toi|projets)\b/;
const MOTS = new RegExp(`(?<![\\p{L}\\d_./-])(?:${[
  "le|la|les|un|une|des|du|au|aux|et|ou|est|sont|pas|plus|pour|dans|avec|sans|sur|sous|chez|par|que|qui|ce|cette|ces|ton|ta|tes|sa|ses|tu|il|elle",
  "aucun|aucune|rien|encore|oui|non|jour|jours|heure|heures|toutes|tous|chaque|demain|hier",
  "ouvrir|ouvre|fermer|annuler|enregistrer|ajouter|retirer|supprimer|modifier|corriger|continuer|parcourir|choisir|changer|connecter|terminer|allumer|rallumer|renvoyer",
  "accueil|courrier|agenda|graphe|projet|projets|lien|liens|boutique|vitrine|travaille|attend|compte|comptes|fiche|consigne|savoir-faire|actif|inactif|toi|exemple|rendu|rendue",
].join("|")})(?![\\p{L}\\d_/-]|\\.\\p{L}|:\\S)`, "iu");

/** Ce texte contient-il du français ? */
export const francais = (texte) => LETTRES.test(texte) || DEUX_POINTS.test(texte) || CHEMIN.test(texte) || MOTS.test(texte);

// Un mot seul en minuscules est un nom du protocole (« eteint »), sauf là où il s'affiche.
const nomDeCode = (t) => /^[a-z0-9@./:#_\-[\]="'>~*,() ]*$/.test(t) && (/[-./:#[\]=>]/.test(t) || !/ /.test(t));
const VUS = /^(?:aria-label|title|placeholder|alt|label|titre|note|vide|exemple|quoi)$/;

/** Cette chaîne arrive-t-elle telle quelle à l'écran : enfant d'une balise, ou attribut qui se lit ? */
function affichee(n) {
  let [enfant, p] = [n, n.parent];
  while (ts.isParenthesizedExpression(p) || (ts.isConditionalExpression(p) && p.condition !== enfant) || (ts.isBinaryExpression(p) && p.right === enfant && /^(?:&&|\|\||\?\?)$/.test(p.operatorToken.getText()))) [enfant, p] = [p, p.parent];
  if (ts.isJsxExpression(p)) p = p.parent;
  return ts.isJsxAttribute(p) ? VUS.test(p.name.getText()) : ts.isJsxElement(p) || ts.isJsxFragment(p);
}

/** Les textes d'un fichier TypeScript, sans les imports, les types, les classes ni les noms du protocole. */
export function textes(source, nom) {
  const f = ts.createSourceFile(nom, source, ts.ScriptTarget.Latest, true, nom.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lus = [];
  const dire = (n, t) => {
    const texte = t.replace(/\s+/g, " ").trim();
    if (/\p{L}{2}/u.test(texte)) lus.push({ ligne: f.getLineAndCharacterOfPosition(n.getStart()).line + 1, texte });
  };
  (function voir(n) {
    if (ts.isImportDeclaration(n) || ts.isTypeNode(n)) return;
    if (ts.isJsxAttribute(n) && /^(?:className|type|role|key|id|href|d|quoi|data-.*)$/.test(n.name.getText())) return;
    if (ts.isJsxText(n)) dire(n, n.text);
    else if (ts.isStringLiteralLike(n)) {
      if (affichee(n) || !nomDeCode(n.text)) dire(n, n.text);
    } else if (ts.isTemplateExpression(n)) {
      const t = n.head.text + n.templateSpans.map((s) => `X${s.literal.text}`).join("");
      if (!/^(?:rk-|v2-|\[data)/.test(t)) dire(n, t);
    }
    ts.forEachChild(n, voir);
  })(f);
  return lus;
}

/** Les textes que la feuille de style écrit à l'écran. */
export const textesCss = (source) => [...source.matchAll(/content:\s*"([^"]*\p{L}{2}[^"]*)"/gu)].map((m) => m[1]);
