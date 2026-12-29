import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

// Ce que l'utilisateur lit est en anglais, alors que le code et ses commentaires sont en francais : un texte
// ajoute par habitude se verrait la. Les textes ecrits aux agents (mission, courrier, regles) n'en sont pas.
const LUS = /(?:Error|ErreurRequete|refuser|noter|juger|titre|dire)\((.*)|texte: (?:\[|`|")(.*)/;
const FRANCAIS = /[éèêàçùôîÉÀ«»]|["`. (](?:le|la|les|un|une|des|du|est|pas|pour|dans) |\w :(?: |")/;
const AUX_AGENTS = /non\(|ok: true|Règle Berlioz|\[Berlioz\]/;

const textesLus = (source) => source.split("\n").map((l) => l.trim()).filter((l) => !l.startsWith("//") && LUS.test(l) && !AUX_AGENTS.test(l))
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
