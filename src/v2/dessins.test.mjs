import test from "node:test";
import assert from "node:assert/strict";
import { dessinConnexion, dessinFichier, dessinSkill } from "./dessins.ts";
import { MARQUES } from "./marques.ts";

test("une connexion qui porte le nom d'une marque a son logo", () => {
  for (const [nom, logo] of [["github", "github"], ["GitHub", "github"], ["claude.ai Notion", "notion"], ["google-drive", "googledrive"], ["Google Calendar", "google"], ["plugin:supabase:supabase", "supabase"]]) {
    assert.equal(dessinConnexion(nom), logo, nom);
    assert.ok(logo in MARQUES, logo);
  }
});

test("sinon une icône d'après ses mots, et une prise quand rien ne s'y lit", () => {
  for (const [nom, trait] of [["claude.ai Gmail", "mail"], ["calendar", "agenda"], ["pdf-reader", "fichier"], ["dictation", "micro"], ["weather", "prise"], ["", "prise"]]) assert.equal(dessinConnexion(nom), trait, nom);
  // Un mot entier, pas un morceau : ni « hub », ni « notions ».
  assert.equal(dessinConnexion("github2jira"), "prise");
  assert.equal(dessinConnexion("notions"), "prise");
});

test("un skill a l'icône de son sujet, un éclair sinon", () => {
  for (const [nom, trait] of [["code-review", "code"], ["commit", "commit"], ["release-notes", "etiquette"], ["journal", "livre"], ["tests", "essai"], ["word-document", "fichier"], ["translation", "eclair"]]) assert.equal(dessinSkill(nom), trait, nom);
});

test("un fichier lu au démarrage a l'icône de sa sorte", () => {
  assert.deepEqual(["User", "Project", "Local", "AutoMem", null, "Inconnu"].map(dessinFichier), ["personne", "dossier", "dossier", "couches", "fichier", "fichier"]);
});
