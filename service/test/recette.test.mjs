import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { reponseEnvoi, trierCourrier } from "../recette/outils.mjs";
import { jetable } from "./faux.mjs";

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

test("dossier d'une recette : jamais sous le dossier du compte ni sous HOME, meme par un lien", () => {
  const base = jetable();
  const maison = path.join(base, "maison");
  fs.mkdirSync(maison);
  fs.symlinkSync(maison, path.join(base, "lien"));
  const outils = new URL("../recette/outils.mjs", import.meta.url).href;
  const refuse = (dossier, HOME = maison) => {
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(outils)})`], { encoding: "utf8", env: { ...process.env, HOME, RECETTE_DOSSIER: dossier } });
    assert.equal(r.status !== 0, /hors du dossier personnel/.test(r.stderr), r.stderr);
    return r.status !== 0;
  };
  for (const d of [maison, path.join(maison, "essais", "un"), path.join(base, "lien", "essais"), path.join(os.userInfo().homedir, "essais")]) assert.equal(refuse(d), true, d);
  // HOME lui-meme donne par un lien.
  assert.equal(refuse(path.join(maison, "essais"), path.join(base, "lien")), true);
  for (const d of [path.join(base, "essais"), `${maison}-autre`]) assert.equal(refuse(d), false, d);
});
