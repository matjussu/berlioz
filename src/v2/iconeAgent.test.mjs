import test from "node:test";
import assert from "node:assert/strict";
import { avatarAgent } from "./lib/agentAvatar.ts";
import { iconeAgent, sansCouleur } from "./iconeAgent.ts";

const noms = ["main", "website-2", ...["app", "shop", "work", "report", "site"].flatMap((p) => Array.from({ length: 60 }, (_, i) => `${p}-${i}`))];
const formes = (svg) => svg.replace(/#[0-9a-f]{6}/gi, "#");

test("aucune icône en noir et blanc, et le dessin ne change pas", () => {
  const grises = noms.filter((n) => sansCouleur(avatarAgent(n)));
  assert.ok(grises.length > 20, `le générateur en rend ${grises.length} sans couleur : sans elles, ce test ne dirait rien`);
  assert.deepEqual(noms.filter((n) => sansCouleur(iconeAgent(n))), []);
  for (const n of noms) assert.equal(formes(iconeAgent(n)), formes(avatarAgent(n)));
});

test("une icône déjà en couleur reste telle quelle", () => {
  const vives = noms.filter((n) => !sansCouleur(avatarAgent(n)));
  assert.ok(vives.length > 20);
  for (const n of vives) assert.equal(iconeAgent(n), avatarAgent(n));
});
