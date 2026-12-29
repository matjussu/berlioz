import assert from "node:assert/strict";
import { test } from "node:test";
import { nouvelles } from "./annonces.ts";

const a = (etat, question = null) => ({ nom: "boutique-1", etat, question });

test("rien n'est annoncé au premier regard, ni pour un agent qui n'a pas changé", () => {
  assert.deepEqual(nouvelles(null, [a("t-attend", "On y va ?")]), []);
  assert.deepEqual(nouvelles([a("t-attend", "On y va ?")], [a("t-attend", "On y va ?")]), []);
  assert.deepEqual(nouvelles([a("travaille")], [a("libre")]), []);
});

test("une question neuve et un arrêt sont annoncés, une fois", () => {
  assert.deepEqual(nouvelles([a("travaille")], [a("t-attend", "On y va ?")]), ["boutique-1 is waiting for you. On y va ?"]);
  assert.deepEqual(nouvelles([a("t-attend", "On y va ?")], [a("t-attend", "Sûr ?")]), ["boutique-1 is waiting for you. Sûr ?"]);
  assert.deepEqual(nouvelles([a("travaille")], [a("interrompu")]), ["boutique-1 stopped without warning."]);
});
