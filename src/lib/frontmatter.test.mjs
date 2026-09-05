import { test } from "node:test";
import assert from "node:assert/strict";
import { splitFrontmatter, reattachFrontmatter } from "./frontmatter.mjs";

// PROPRIETE CENTRALE : split est une PARTITION, donc le re-attachement rend
// l'original OCTET POUR OCTET (c'est la garantie utile a la sauvegarde du lot 2 :
// le frontmatter conserve n'est jamais reformate). Fixtures hermetiques couvrant
// les formes rencontrees dans le corpus reel du gate.
const cases = {
  "frontmatter + corps": "---\ntitle: X\ntags:\n  - a\n  - b\n---\n\n# Titre\n\ncorps\n",
  "frontmatter CRLF": "---\r\ntitle: X\r\n---\r\n# Corps\r\n",
  "sans saut de ligne final": "---\ntitle: X\n---",
  "frontmatter seul (aucun corps)": "---\ntitle: X\n---\n",
  "sans frontmatter": "# Titre\n\ncorps normal, aucun bloc de tete\n",
  "regle horizontale de tete (non-frontmatter)": "---\n\ndu texte apres une regle, pas de fermeture\n",
  "chaine vide": "",
};

for (const [nom, src] of Object.entries(cases)) {
  test(`split puis reattach = octet pour octet : ${nom}`, () => {
    const { frontmatter, body } = splitFrontmatter(src);
    assert.equal(reattachFrontmatter(frontmatter, body), src);
  });
}

test("detache le bloc quand il est present", () => {
  const { frontmatter, body } = splitFrontmatter("---\na: 1\n---\n# B\n");
  assert.ok(frontmatter.startsWith("---") && frontmatter.trimEnd().endsWith("---"));
  assert.equal(body, "# B\n");
});

test("aucun frontmatter : body = tout, frontmatter vide", () => {
  const { frontmatter, body } = splitFrontmatter("# pas de fm\ncorps\n");
  assert.equal(frontmatter, "");
  assert.equal(body, "# pas de fm\ncorps\n");
});

test("une regle horizontale de tete n'est PAS prise pour un frontmatter", () => {
  const src = "---\n\ntexte, aucune fermeture ---\n";
  const { frontmatter } = splitFrontmatter(src);
  assert.equal(frontmatter, "");
});
