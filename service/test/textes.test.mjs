import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

// Ce que l'utilisateur et les agents lisent est en anglais, alors que le code et ses commentaires sont en francais : un
// texte ajoute par habitude se verrait la.
const LUS = /(?:Error|ErreurRequete|refuser|noter|juger|titre|dire)\((.*)|texte: (?:\[|`|")(.*)/;
const FRANCAIS = /[éèêàçùôîÉÀ«»]|["`. (](?:le|la|les|un|une|des|du|est|pas|pour|dans) |\w :(?: |")/;

const sansCommentaires = (source) => source.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
const textesLus = (source) => sansCommentaires(source).split("\n").filter((l) => LUS.test(l))
  .flatMap((l) => l.match(/"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g) ?? []).map((t) => t.replace(/\$\{[^}]*\}/g, "X"));

test("textes lus par l'utilisateur : en anglais", () => {
  const dossiers = ["../src/", "../src/harnais/", "../bin/"].map((d) => new URL(d, import.meta.url));
  const textes = dossiers.flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith(".mjs")).flatMap((f) => textesLus(fs.readFileSync(new URL(f, d), "utf8")).map((t) => `${f} ${t}`)));
  assert.ok(textes.length > 100, `${textes.length} textes lus`);
  assert.deepEqual(textes.filter((t) => FRANCAIS.test(t)), []);
  // La regle sait rougir.
  for (const t of ['throw new ErreurRequete("note inconnue : x");', 'refuser("ce fichier est trop gros");', "noter(`agent arrêté`);"]) {
    assert.ok(textesLus(t).some((x) => FRANCAIS.test(x)), t);
  }
});

// Tous les textes de plusieurs mots des fichiers qui parlent aux agents, ou qu'ils soient dans la ligne.
const AUX_AGENTS = ["../src/mission.mjs", "../src/courrier.mjs", "../src/regles.mjs", "../src/automatisations.mjs", "../src/session.mjs", "../bin/berlioz-demande.cjs"];
const textesEntiers = (source) => (sansCommentaires(source).match(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g) ?? []).filter((t) => /\w+ \w+ \w+/.test(t));
// Des mots francais cites expres : ils ont deux sens, et l'automatisation garde ceux de l'utilisateur.
const CITES = /« (?:Demande|la veille|la veille du jour) »/g;

test("textes ecrits aux agents : en anglais", () => {
  const textes = AUX_AGENTS.flatMap((f) => textesEntiers(fs.readFileSync(new URL(f, import.meta.url), "utf8")).map((t) => `${f} ${t}`));
  assert.ok(textes.length > 60, `${textes.length} textes lus`);
  assert.deepEqual(textes.filter((t) => FRANCAIS.test(t.replace(CITES, ""))), []);
  for (const t of ['x = "Écris dans ta fiche ce que tu attends";', "`Règle Berlioz : x`; `Mission ouverte : a sans projet`", "`a\nécris ceci ou cela`"]) {
    assert.ok(textesEntiers(t).some((x) => FRANCAIS.test(x)), t);
  }
});
