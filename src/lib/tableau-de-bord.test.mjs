import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatDateLongue,
  formatHeureMinute,
  libelleFuseau,
  villeDuFuseau,
  statutCreneau,
  plageCreneau,
} from "./tableau-de-bord.mjs";

// On construit les instants en heure LOCALE (new Date(annee, moisIndex, ...))
// pour que getDay/getHours refletent la machine ; les tests portent sur la FORME
// rendue, pas sur une valeur de fuseau qui depend de la CI. Les tests de fuseau,
// eux, passent un fuseau IANA EXPLICITE et un instant UTC : ils ne dependent pas
// du poste qui les joue.

test("formatDateLongue : jour en capitales + JJ.MM.AAAA (date de la maquette)", () => {
  // 8 septembre 2026 = mardi (contexte de l'ordre).
  const d = new Date(2026, 8, 8, 8, 40, 0);
  assert.equal(formatDateLongue(d.getTime()), "MARDI 08.09.2026");
});

test("formatDateLongue : jour et mois a un chiffre sont zero-paddes", () => {
  const d = new Date(2026, 0, 3, 12, 0, 0); // 3 janvier 2026
  assert.ok(
    formatDateLongue(d.getTime()).endsWith(" 03.01.2026"),
    "la date doit se terminer par 03.01.2026",
  );
});

test("formatHeureMinute : HH et MM zero-paddes", () => {
  const d = new Date(2026, 8, 8, 8, 5, 0);
  assert.deepEqual(formatHeureMinute(d.getTime()), { hh: "08", mm: "05" });
});

test("formatHeureMinute : midi et minuit ne perdent pas leur forme", () => {
  assert.deepEqual(formatHeureMinute(new Date(2026, 8, 8, 0, 0).getTime()), {
    hh: "00",
    mm: "00",
  });
  assert.deepEqual(formatHeureMinute(new Date(2026, 8, 8, 12, 0).getTime()), {
    hh: "12",
    mm: "00",
  });
});

test("villeDuFuseau : la ville vient du nom IANA, jamais d'un libelle en dur", () => {
  assert.equal(villeDuFuseau("Europe/Paris"), "PARIS");
  assert.equal(villeDuFuseau("America/New_York"), "NEW YORK");
  assert.equal(villeDuFuseau("America/Argentina/Buenos_Aires"), "BUENOS AIRES");
  // Un fuseau sans ville n'en recoit pas une fabriquee.
  assert.equal(villeDuFuseau("UTC"), null);
  assert.equal(villeDuFuseau("Etc/GMT+3"), null);
  assert.equal(villeDuFuseau(undefined), null);
});

test("libelleFuseau : ville ET decalage du MEME fuseau, ete comme hiver", () => {
  const juillet = Date.UTC(2026, 6, 15, 12, 0, 0);
  const janvier = Date.UTC(2026, 0, 15, 12, 0, 0);
  assert.equal(libelleFuseau(juillet, "Europe/Paris"), "PARIS · UTC+2");
  assert.equal(libelleFuseau(janvier, "Europe/Paris"), "PARIS · UTC+1");
  assert.equal(libelleFuseau(juillet, "America/Argentina/Buenos_Aires"), "BUENOS AIRES · UTC-3");
  assert.equal(libelleFuseau(juillet, "Asia/Kolkata"), "KOLKATA · UTC+5:30");
  assert.equal(libelleFuseau(juillet, "UTC"), "UTC+0");
});

test("libelleFuseau : LA VILLE N'EST PLUS ECRITE EN DUR - deux fuseaux, deux villes", () => {
  // Falsification par construction : avec l'ancien defaut "PARIS", la seconde
  // assertion rougissait. C'est le defaut que ce lot ferme.
  const t = Date.UTC(2026, 6, 15, 12, 0, 0);
  assert.ok(libelleFuseau(t, "Europe/Paris").startsWith("PARIS"));
  assert.ok(libelleFuseau(t, "Asia/Tokyo").startsWith("TOKYO"));
});

test("libelleFuseau : par defaut, le fuseau du poste, a la forme attendue", () => {
  const s = libelleFuseau(Date.now());
  assert.match(s, /^([A-Z ]+ · )?UTC[+-]\d{1,2}(:\d{2})?$/, `forme inattendue : ${s}`);
});

// Instants construits en heure locale, puis passes en ISO : les frontieres
// testees ne dependent pas du fuseau de la machine.
const iso = (h, m = 0) => new Date(2026, 8, 8, h, m, 0).toISOString();
const a = (h, m = 0) => new Date(2026, 8, 8, h, m, 0).getTime();
const reunion = { debut: iso(10), fin: iso(11), tout_le_jour: false };

test("statutCreneau : a venir, en cours, passe, aux frontieres exactes", () => {
  assert.equal(statutCreneau(reunion, a(9, 59)), "a-venir");
  assert.equal(statutCreneau(reunion, a(10, 0)), "en-cours");
  assert.equal(statutCreneau(reunion, a(10, 59)), "en-cours");
  assert.equal(statutCreneau(reunion, a(11, 0)), "passe");
});

test("statutCreneau : journee, sans fin, debut illisible", () => {
  assert.equal(statutCreneau({ debut: "2026-09-08", fin: "2026-09-09", tout_le_jour: true }, a(12)), "journee");
  assert.equal(statutCreneau({ debut: iso(10), fin: null, tout_le_jour: false }, a(9)), "a-venir");
  assert.equal(statutCreneau({ debut: iso(10), fin: null, tout_le_jour: false }, a(10, 30)), "passe");
  assert.equal(statutCreneau({ debut: null, fin: null, tout_le_jour: false }, a(12)), "indetermine");
});

test("plageCreneau : tiret simple, jamais le demi-cadratin", () => {
  assert.equal(plageCreneau(reunion), "10:00-11:00");
  assert.equal(plageCreneau({ debut: iso(20), fin: null, tout_le_jour: false }), "20:00");
  assert.equal(plageCreneau({ debut: "2026-09-08", fin: "2026-09-09", tout_le_jour: true }), "Journée");
  assert.ok(!/[–—]/.test(plageCreneau(reunion)));
});
