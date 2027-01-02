import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { francais, textes, textesCss } from "./francais.mjs";
import { TITRES_COMPTE_RENDU } from "./mission.ts";

const lire = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8");
// Les titres que l'agent écrit dans sa fiche : du protocole, que la fenêtre traduit (mission.ts).
const PROTOCOLE = new Set([...TITRES_COMPTE_RENDU, "Où en est-on"]);

test("ce que la fenêtre affiche est en anglais", () => {
  const fichiers = [...fs.readdirSync(new URL(".", import.meta.url)), ...fs.readdirSync(new URL("lib", import.meta.url)).map((f) => `lib/${f}`)].filter((f) => /\.tsx?$/.test(f)).concat("exemple/service.ts");
  const lus = fichiers.flatMap((f) => textes(lire(f), f).map((t) => ({ ...t, ou: `${f}:${t.ligne}` })));
  const css = ["base.css", "v2.css"].flatMap((f) => textesCss(lire(f)));
  assert.ok(lus.length > 600 && css.length >= 2, `${lus.length} textes dans ${fichiers.length} fichiers, ${css.length} dans la feuille de style`);
  assert.deepEqual(lus.filter((t) => francais(t.texte) && !PROTOCOLE.has(t.texte)).map((t) => `${t.ou} ${t.texte}`), []);
  assert.deepEqual(css.filter(francais), []);
  assert.match(lire("../../v2.html"), /<html lang="en">/);
});

test("un texte français rougit, où qu'il soit écrit", () => {
  for (const code of [
    "<p>Aucune mission ouverte.</p>",
    "<b>{ouvert ? 'annuler' : 'open'}</b>",
    "<b>{pret && 'fermer'}</b>",
    '<button aria-label="Retirer" />',
    '<Bloc titre="projets" />',
    "<p title={`Ouvrir ${x}`} />",
    "const m = `Berlioz : ${x}`;",
    'const m = "lu il y a longtemps";',
    'const m = "Réglages";',
  ]) assert.ok(textes(code, "essai.tsx").some((t) => francais(t.texte)), code);
  assert.ok(textesCss('a::after { content: "ouvrir"; }').some(francais));
});

test("l'anglais et les noms du protocole ne rougissent pas", () => {
  for (const code of ["<p>Waiting for you: 3 agents</p>", 'const e = "eteint";', '<b data-etat="travaille" className="v2-liens" />', 'const f = "/home/example/Berlioz/agents/shop-5/reglages.json";']) {
    assert.deepEqual(textes(code, "essai.tsx").filter((t) => francais(t.texte)), [], code);
  }
});
