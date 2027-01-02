import assert from "node:assert/strict";
import { test } from "node:test";
import { reponseEnvoi, trierCourrier } from "../recette/outils.mjs";

const ligne = (de, vers, texte, etat) => ({ de, vers, texte, refuse: etat === "refuse", remis: etat === "remis" });
const perdus = (...l) => trierCourrier(l).perdus.map((x) => x.texte);

test("courrier d'une recette : un refus renvoye n'est pas une perte, le reste en est une", () => {
  assert.deepEqual(perdus(ligne("a", "b", "un", "refuse"), ligne("a", "b", "un, redit", "remis")), []);
  assert.deepEqual(perdus(ligne("a", "nom vu", "un", "refuse"), ligne("a", "b", "un", "remis")), []);
  // Jamais renvoye, renvoye par un autre, ou remis avant le refus.
  assert.deepEqual(perdus(ligne("a", "b", "un", "refuse")), ["un"]);
  assert.deepEqual(perdus(ligne("a", "b", "un", "refuse"), ligne("c", "b", "un", "remis")), ["un"]);
  assert.deepEqual(perdus(ligne("a", "b", "zero", "remis"), ligne("a", "b", "un", "refuse")), ["un"]);
  // Accepte et pas arrive : en cause, meme si le suivant arrive.
  assert.deepEqual(perdus(ligne("a", "b", "un", "pas parti"), ligne("a", "b", "un", "remis")), ["un"]);
});

test("courrier d'une recette : la reponse lue est celle de l'envoi qui n'est pas arrive", () => {
  const envoi = (id, message) => ({ message: { content: [{ type: "tool_use", name: "SendMessage", id, input: { message } }] } });
  const reponse = (id, content) => ({ message: { content: [{ type: "tool_result", tool_use_id: id, content }] } });
  const l = [envoi("1", "autre"), reponse("1", "Error: autre"), envoi("2", "un"), reponse("2", "Error: la raison"), envoi("3", "un"), reponse("3", [{ type: "text", text: '{"success":true}' }])];
  assert.equal(reponseEnvoi(l, { texte: "un" }), "Error: la raison");
  assert.equal(reponseEnvoi(l, { texte: "deux" }), "aucune réponse gardée");
});
