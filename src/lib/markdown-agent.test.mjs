// PARSEUR MARKDOWN DE LA REPONSE D'AGENT (lot B), pur et node-testable.
//
// LES GARANTIES ET LEUR FALSIFICATION (regle 9 du CLAUDE.md) :
//
//   1. LE MARKDOWN EST STRUCTURE. Titres, listes, gras, italique, code inline,
//      blocs de code, liens deviennent des noeuds typés. C1 a C6.
//
//   2. AUCUNE INJECTION AU NIVEAU DONNEE. Le parseur n'a AUCUN type de noeud
//      "html" : un `<script>`, un `<img onerror=...>`, un `onclick=` restent du
//      TEXTE litteral. C'est structurel (aucun noeud ne peut porter du HTML), et
//      C7 le mesure : le litteral est preservé, jamais transformé. Le levier de
//      cette garantie vit au RENDU (`markdown-echappement-desarme`, uiSabotage) :
//      cote donnee il n'y a rien a casser, c'est le sens de "structurel".
//
//   3. LE SCHEMA D'UN LIEN EST FILTRE. `[x](javascript:...)` degrade en texte
//      (href null) ; http/https/mailto/tel et le relatif passent. C8 + C9.
//      FALSIFICATION : ROSTER_SABOTAGE=markdown-lien-schema-non-filtre -> C9 ROUGIT
//      (le javascript: survit). Sans ce levier, "aucun lien javascript:" ne serait
//      garde par rien.
//
// C10 (tolérance au flux) juge que du Markdown PARTIEL ne leve jamais et degrade
// proprement ; le levier ne le touche pas.

import { test } from "node:test";
import assert from "node:assert/strict";
import { analyserMarkdown, analyserInline, assainirHref } from "./markdown-agent.mjs";

const actifs = new Set((process.env.ROSTER_SABOTAGE ?? "").split(",").map((s) => s.trim()));
const opts = { schemaNonFiltre: actifs.has("markdown-lien-schema-non-filtre") };

/** Concatene le texte litteral d'un arbre inline (pour verifier la preservation). */
function texteBrut(noeuds) {
  return noeuds
    .map((n) => {
      if (n.type === "texte") return n.valeur;
      if (n.type === "code") return n.valeur;
      if (n.contenu) return texteBrut(n.contenu);
      return "";
    })
    .join("");
}

test("C1 - un titre par niveau (borne a 3), avec son contenu inline", () => {
  const b = analyserMarkdown("# Un\n## Deux\n### Trois\n#### Quatre", opts);
  assert.deepEqual(
    b.map((x) => [x.type, x.niveau]),
    [
      ["titre", 1],
      ["titre", 2],
      ["titre", 3],
      ["titre", 3],
    ],
  );
  assert.equal(texteBrut(b[0].contenu), "Un");
});

test("C2 - une liste non ordonnee, un item par ligne", () => {
  const b = analyserMarkdown("- alpha\n- beta\n- gamma", opts);
  assert.equal(b.length, 1);
  assert.equal(b[0].type, "liste");
  assert.equal(b[0].ordonnee, false);
  assert.equal(b[0].items.length, 3);
  assert.equal(texteBrut(b[0].items[1]), "beta");
});

test("C3 - une liste ordonnee est marquee ordonnee", () => {
  const b = analyserMarkdown("1. un\n2. deux", opts);
  assert.equal(b[0].type, "liste");
  assert.equal(b[0].ordonnee, true);
  assert.equal(b[0].items.length, 2);
});

test("C4 - gras et italique ; `_` reste litteral (snake_case sauf)", () => {
  const g = analyserInline("**gras** et *penché*", opts);
  assert.equal(g.find((n) => n.type === "gras")?.contenu[0].valeur, "gras");
  assert.equal(g.find((n) => n.type === "italique")?.contenu[0].valeur, "penché");
  // `_` ne coupe JAMAIS : total_cost_usd reste un seul texte.
  const s = analyserInline("total_cost_usd", opts);
  assert.equal(s.length, 1);
  assert.equal(s[0].type, "texte");
  assert.equal(s[0].valeur, "total_cost_usd");
  // `2 * 3` : borne blanche, pas d'italique.
  const mult = analyserInline("2 * 3 * 4", opts);
  assert.ok(!mult.some((n) => n.type === "italique"), "2 * 3 ne devient pas de l'italique");
});

test("C5 - code inline, et un bloc de code cloture garde sa langue et son corps", () => {
  const inl = analyserInline("appelle `int()` ici", opts);
  const code = inl.find((n) => n.type === "code");
  assert.equal(code?.valeur, "int()");
  const b = analyserMarkdown("```js\nconst a = 1;\nconst b = 2;\n```", opts);
  assert.equal(b[0].type, "bloc-code");
  assert.equal(b[0].langue, "js");
  assert.equal(b[0].code, "const a = 1;\nconst b = 2;");
});

test("C6 - un lien http est parse avec son libelle et son href", () => {
  const inl = analyserInline("voir [le site](https://exemple.fr/x) ici", opts);
  const lien = inl.find((n) => n.type === "lien");
  assert.equal(lien?.href, "https://exemple.fr/x");
  assert.equal(texteBrut(lien.contenu), "le site");
});

test("C7 - AUCUNE INJECTION : le HTML brut reste du texte litteral (structurel)", () => {
  const attaques = [
    "<script>alert(1)</script>",
    '<img src=x onerror="alert(1)">',
    '<a href="#" onclick="steal()">clic</a>',
    "<iframe src=javascript:alert(1)></iframe>",
  ];
  for (const a of attaques) {
    const b = analyserMarkdown(a, opts);
    // Aucun noeud ne porte de champ "html" ni de type inconnu : on parcourt tout
    // l'arbre et on exige que chaque feuille soit texte/code, et que le litteral
    // dangereux soit preserve tel quel (donc destine a etre ECHAPPE par React).
    const brut = b.map((bl) => texteBrut(bl.contenu ?? [])).join("");
    assert.ok(brut.includes(a) || brut.includes(a.replace(/\s+/g, " ")), `litteral preservé pour: ${a}`);
    // Le levier de sabotage n'existe pas ici : le parseur ne PEUT PAS emettre de
    // HTML, il n'a pas de type pour ca. On le prouve en cherchant un type hors liste.
    const types = new Set();
    const marcher = (ns) => ns.forEach((x) => {
      types.add(x.type);
      if (x.contenu) marcher(x.contenu);
      if (x.items) x.items.forEach(marcher);
    });
    marcher(b);
    for (const t of types) {
      assert.ok(
        ["titre", "paragraphe", "liste", "bloc-code", "separateur", "texte", "gras", "italique", "code", "lien"].includes(t),
        `type de noeud connu et sûr: ${t}`,
      );
    }
  }
});

test("C8 - schemas admis : http, https, mailto, tel, relatif, ancre", () => {
  for (const url of [
    "https://x.fr",
    "http://x.fr",
    "mailto:a@b.fr",
    "tel:+33100000000",
    "/chemin/relatif",
    "./voisin",
    "#ancre",
    "exemple.fr/page",
  ]) {
    assert.equal(assainirHref(url, opts), url, `admis: ${url}`);
  }
});

test("C9 - FALSIFICATION : le schema javascript: est refusé (levier -> ROUGIT)", () => {
  // On assère le comportement CORRECT sans jamais brancher sur le levier : c'est
  // `opts` (qui PORTE le levier) qu'on passe au module. Hors levier, tout est
  // refusé et C9 est vert ; sous ROSTER_SABOTAGE=markdown-lien-schema-non-filtre,
  // assainirHref rend l'URL dangereuse au lieu de null, et CES MEMES assertions
  // rougissent. Un test qui asserait l'issue sabotée sous levier ne saurait pas
  // echouer, et ne prouverait rien (regle 9).
  const attaques = [
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "java\tscript:alert(1)", // controle intercale
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
  ];
  for (const a of attaques) {
    assert.equal(assainirHref(a, opts), null, `refusé: ${a}`);
  }
  // Un lien javascript: degrade en lien href null (rendu en texte par le composant).
  const inl = analyserInline("[clic](javascript:alert(1))", opts);
  const lien = inl.find((n) => n.type === "lien");
  assert.ok(lien, "le noeud lien existe");
  assert.equal(lien.href, null, "href degradé à null");
});

test("C10 - tolérance au flux : du Markdown PARTIEL ne leve jamais et degrade", () => {
  const partiels = [
    "**gras non fermé",
    "`code non fermé",
    "[lien tronqué](http",
    "```js\ncode sans cloture",
    "# ",
    "",
    "- ",
    "texte\n\n\n\nespacé",
  ];
  for (const p of partiels) {
    assert.doesNotThrow(() => analyserMarkdown(p, opts), `ne leve pas: ${JSON.stringify(p)}`);
  }
  // Un gras non fermé reste litteral (pas d'emphase).
  const g = analyserInline("**gras non fermé", opts);
  assert.ok(!g.some((n) => n.type === "gras"), "gras non fermé = litteral");
  assert.ok(texteBrut(g).includes("**gras non fermé"));
  // Un bloc de code non clos court jusqu'a la fin.
  const b = analyserMarkdown("```\nligne une\nligne deux", opts);
  assert.equal(b[0].type, "bloc-code");
  assert.equal(b[0].code, "ligne une\nligne deux");
});
