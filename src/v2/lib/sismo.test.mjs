import test from "node:test";
import assert from "node:assert/strict";
import { FENETRE_MIN, traitsSismo } from "./sismo.ts";

test("le sismographe montre les dix dernières minutes, et ne confond pas « rien » et « pas mesuré »", () => {
  const fin = Date.parse("2026-09-11T09:00:00.000Z");
  const il_y_a = (s, sens) => ({ at: new Date(fin - s * 1000).toISOString(), sens });
  const entrees = [il_y_a(700, "lecture"), il_y_a(300, "ecriture"), il_y_a(0, "delegation")];
  assert.equal(FENETRE_MIN, 10);
  assert.deepEqual(traitsSismo({ mesure: true, entrees }, fin), [{ x: 50, sens: "ecriture" }, { x: 100, sens: "delegation" }]);
  assert.deepEqual(traitsSismo({ mesure: true, entrees: [] }, fin), []);
  assert.equal(traitsSismo({ mesure: false, entrees: [] }, fin), null);
  assert.equal(traitsSismo(null, fin), null);
});
