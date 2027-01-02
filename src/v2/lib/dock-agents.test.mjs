import test from "node:test";
import assert from "node:assert/strict";
import { BANDE, BANDE_COMPACTE, FOND_VISIBLE, LARGEUR_DEFAUT, LARGEUR_MIN, MAX_FICHES, disposition, dockVide, fermerFiche, lireDock, ouvrirFiche, serialiserDock } from "./dock-agents.ts";

const ouvrir = (...noms) => noms.reduce(ouvrirFiche, dockVide());

test("ouvrir : la fiche ouverte est la fiche lue, rouvrir ne duplique pas, la cinquième ferme la plus ancienne", () => {
  const deux = ouvrir("a", "b");
  assert.deepEqual(deux, { ouverts: ["a", "b"], lue: "b" });
  assert.deepEqual(ouvrirFiche(deux, "a"), { ouverts: ["a", "b"], lue: "a" });
  assert.deepEqual(ouvrir("a", "b", "c", "d", "e"), { ouverts: ["b", "c", "d", "e"], lue: "e" });
  assert.equal(ouvrirFiche(deux, ""), deux);
});

test("fermer : on lit la dernière ouverte, et fermer une bande ne change pas la lecture", () => {
  const d = ouvrir("a", "b", "c", "a");
  assert.deepEqual(fermerFiche(d, "b"), { ouverts: ["a", "c"], lue: "a" });
  assert.deepEqual(fermerFiche(d, "a"), { ouverts: ["b", "c"], lue: "c" });
  assert.deepEqual(fermerFiche(ouvrir("a"), "a"), dockVide());
  assert.equal(fermerFiche(d, "absent"), d);
});

test("disposition à 1024 : le message des bandes cède d'abord, la fiche lue garde ses 480", () => {
  const a = (n, largeur = LARGEUR_DEFAUT) => disposition({ n, largeur, dispo: 1024 });
  assert.deepEqual(a(1), { lue: 480, bande: 0, compacte: false, total: 480, maxLue: 942 });
  assert.deepEqual(a(2), { lue: 480, bande: BANDE, compacte: false, total: 480 + BANDE, maxLue: 700 });
  assert.deepEqual(a(3), { lue: 480, bande: BANDE_COMPACTE, compacte: true, total: 480 + 2 * 64, maxLue: 636 });
  assert.deepEqual(a(2, 700), { lue: 700, bande: BANDE_COMPACTE, compacte: true, total: 764, maxLue: 700 });
  assert.equal(a(0).total, 0);
});

test("disposition, sur toutes les tailles : le fond reste vu, rien sous 380, les bandes ne réduisent pas la fiche lue", () => {
  let cas = 0;
  for (const dispo of [1024, 1100, 1280, 1440, 1920, 2560]) {
    for (let n = 1; n <= MAX_FICHES; n++) {
      for (let largeur = 300; largeur <= 2600; largeur += 37) {
        const p = disposition({ n, largeur, dispo });
        cas += 1;
        assert.ok(p.lue >= LARGEUR_MIN);
        assert.equal(p.lue, Math.min(Math.max(largeur, LARGEUR_MIN), p.maxLue));
        assert.equal(p.total, p.lue + (n - 1) * p.bande);
        assert.ok(p.total <= (n > 1 ? dispo - FOND_VISIBLE : dispo * 0.96), `${dispo}, ${n} fiches, ${largeur}`);
      }
    }
  }
  assert.ok(cas > 1000, `${cas} dispositions`);
});

test("ce qui est mémorisé se relit ; ce qui est abîmé rend le défaut", () => {
  const d = ouvrir("a", "b");
  const brut = serialiserDock(d, 612.4);
  assert.deepEqual(lireDock(brut, ["a", "b"]), { dock: d, largeur: 612 });
  assert.deepEqual(lireDock(brut, ["a"]).dock, { ouverts: ["a"], lue: "a" });
  const doublons = JSON.stringify({ agents: ["a", "a", "b", "c", "d", "e"], agent: "e", width: "500px" });
  assert.deepEqual(lireDock(doublons, "abcde").dock, { ouverts: ["a", "b", "c", "d"], lue: "d" });
  for (const casse of [null, "", "{", "42", "[]", '{"agents":"a"}', '{"agents":[],"width":"120px"}']) {
    assert.deepEqual(lireDock(casse, ["a"]), { dock: dockVide(), largeur: LARGEUR_DEFAUT }, String(casse));
  }
});
