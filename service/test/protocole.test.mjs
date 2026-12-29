import assert from "node:assert/strict";
import test from "node:test";
import { echec, evenement, lireRequete, reussite, taille, texte } from "../src/protocole.mjs";
import { Tampon } from "../src/terminal.mjs";

test("enveloppe : requete, reponses, evenement", () => {
  assert.deepEqual(lireRequete('{"id":1,"method":"agents.lister"}'), { id: 1, method: "agents.lister", params: {} });
  assert.deepEqual(JSON.parse(reussite(1)), { id: 1, ok: true, result: null });
  assert.deepEqual(JSON.parse(echec(2, new Error("non"))), { id: 2, ok: false, error: "non" });
  assert.deepEqual(JSON.parse(evenement("agent.change", { a: 1 })), { event: "agent.change", params: { a: 1 } });
});

test("requetes refusees, avec leur id quand il est lisible", () => {
  for (const t of ["", "pas du json", "[]", "null"]) assert.throws(() => lireRequete(t), /understand this window/);
  assert.throws(() => lireRequete('{"id":7}'), (e) => e.id === 7);
  assert.throws(() => lireRequete('{"id":7,"method":"x","params":[]}'), (e) => e.id === 7);
  assert.throws(() => texte({ nom: "" }, "nom"), /Choose an agent/);
  for (const v of [0, 1.5, "80", 5000, undefined]) assert.throws(() => taille({ colonnes: v }, "colonnes"), /terminal/);
});

test("tampon : borne, coupe a une ligne, modes retenus, questions retirees", () => {
  const t = new Tampon(100);
  t.ajouter("\x1b[?2004h\x1b[?1004h\x1b[?1004l\x1b[>0q\x1b[c\x1b[?u");
  assert.equal(t.lire(), "\x1b[?2004h\x1b[?1004h\x1b[?1004l");
  for (let i = 0; i < 40; i++) t.ajouter(`ligne ${i}\n`);
  assert.match(t.lire(), /^\x1b\[\?2004h\x1b\[\?1004lligne \d+\n/);
  assert.ok(t.lire().length < 160);
  assert.match(t.lire(), /ligne 39\n$/);
});
