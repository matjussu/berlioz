import test from "node:test";
import assert from "node:assert/strict";
import { libelleFuseau, statutCreneau } from "./jour.ts";

test("la ville et le décalage viennent du même fuseau, été comme hiver", () => {
  const juillet = Date.UTC(2026, 6, 15, 12);
  const janvier = Date.UTC(2026, 0, 15, 12);
  assert.equal(libelleFuseau(juillet, "Europe/Paris"), "PARIS · UTC+2");
  assert.equal(libelleFuseau(janvier, "Europe/Paris"), "PARIS · UTC+1");
  assert.equal(libelleFuseau(juillet, "America/Argentina/Buenos_Aires"), "BUENOS AIRES · UTC-3");
  assert.equal(libelleFuseau(juillet, "Asia/Kolkata"), "KOLKATA · UTC+5:30");
  assert.equal(libelleFuseau(juillet, "UTC"), "UTC+0");
  assert.match(libelleFuseau(juillet), /^([A-Z ]+ · )?UTC[+-]\d{1,2}(:\d{2})?$/);
});

test("un créneau est à venir, en cours ou passé, aux minutes exactes", () => {
  const a = (h, m = 0) => new Date(2026, 8, 8, h, m).getTime();
  const iso = (h) => new Date(a(h)).toISOString();
  const creneau = (debut, fin = null, tout_le_jour = false) => ({ debut, fin, tout_le_jour });
  const reunion = creneau(iso(10), iso(11));
  assert.equal(statutCreneau(reunion, a(9, 59)), "a-venir");
  assert.equal(statutCreneau(reunion, a(10)), "en-cours");
  assert.equal(statutCreneau(reunion, a(10, 59)), "en-cours");
  assert.equal(statutCreneau(reunion, a(11)), "passe");
  assert.equal(statutCreneau(creneau("2026-09-08", "2026-09-09", true), a(12)), "journee");
  assert.equal(statutCreneau(creneau(iso(10)), a(10, 30)), "passe", "sans fin, passé dès qu'il commence");
  assert.equal(statutCreneau(creneau(null), a(12)), "indetermine");
});
