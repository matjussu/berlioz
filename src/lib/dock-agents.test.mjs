// Vecteur du dock des fiches d'agent (lot 2a) : ouverture, repli, fermeture,
// largeurs a 1024 / 1440 / 2560, persistance, dernier message d'une bande.
//
// Les proprietes de ce module sont STRUCTURELLES (une liste bornee, une
// arithmetique de largeurs) : elles se testent en direct, sans levier
// fabrique (regle 9). La garantie falsifiable du lot, "le repli ne perd pas le
// fil", vit dans le rendu : elle a son levier (`repli-demonte-la-fiche`) et son
// vecteur navigateur, verify/panneau-dock.verif.mjs.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BANDE,
  BANDE_COMPACTE,
  FOND_VISIBLE,
  LARGEUR_DEFAUT,
  LARGEUR_MIN,
  LARGEUR_REGLAGES,
  MAX_FICHES,
  cleDock,
  deplierFiche,
  dernierMessage,
  disposition,
  dockVide,
  fermerFiche,
  lireDock,
  ouvrirFiche,
  restreindreDock,
  serialiserDock,
} from "./dock-agents.mjs";

const ouvrir = (...slugs) => slugs.reduce((d, s) => ouvrirFiche(d, s).dock, dockVide());

test("D1 ouvrir : la fiche ouverte est la fiche lue, rouvrir ne duplique pas, la cinquieme ferme la plus ancienne", () => {
  const d1 = ouvrirFiche(dockVide(), "vigie");
  assert.deepEqual(d1.dock, { ouverts: ["vigie"], lue: "vigie" });
  assert.equal(d1.deja, false);

  const d2 = ouvrirFiche(d1.dock, "claudette").dock;
  assert.deepEqual(d2, { ouverts: ["vigie", "claudette"], lue: "claudette" });

  const r = ouvrirFiche(d2, "vigie");
  assert.equal(r.deja, true, "une fiche deja ouverte se signale au lieu de s'ouvrir deux fois");
  assert.deepEqual(r.dock, { ouverts: ["vigie", "claudette"], lue: "vigie" });

  const quatre = ouvrir("a", "b", "c", "d");
  const cinq = ouvrirFiche(quatre, "e");
  assert.equal(cinq.ecartee, "a", "au-dela de quatre, la plus anciennement ouverte se ferme");
  assert.deepEqual(cinq.dock, { ouverts: ["b", "c", "d", "e"], lue: "e" });
  assert.equal(cinq.dock.ouverts.length, MAX_FICHES);

  assert.deepEqual(ouvrirFiche(quatre, "").dock, quatre, "un slug vide n'ouvre rien");
});

test("D2 fermer : la lecture passe a la derniere ouverte, fermer une bande ne change pas la lecture", () => {
  const d = deplierFiche(ouvrir("a", "b", "c"), "a");
  assert.deepEqual(fermerFiche(d, "b"), { ouverts: ["a", "c"], lue: "a" });
  assert.deepEqual(fermerFiche(d, "a"), { ouverts: ["b", "c"], lue: "c" });
  assert.deepEqual(fermerFiche(ouvrir("a"), "a"), { ouverts: [], lue: null });
  assert.equal(fermerFiche(d, "zzz"), d, "fermer une fiche absente ne change rien");
});

test("D3 deplier et restreindre", () => {
  const d = ouvrir("a", "b");
  assert.deepEqual(deplierFiche(d, "a"), { ouverts: ["a", "b"], lue: "a" });
  assert.equal(deplierFiche(d, "zzz"), d);
  assert.deepEqual(restreindreDock(d, ["a"]), { ouverts: ["a"], lue: "a" }, "un agent supprime perd sa fiche");
  assert.equal(restreindreDock(d, ["a", "b", "c"]), d, "rien a retirer : le meme objet");
});

test("D4 disposition a 1024 : le message des bandes cede d'abord, la fiche lue garde ses 480", () => {
  const at = (n, largeur = LARGEUR_DEFAUT) => disposition({ n, largeur, dispo: 1024 });
  assert.deepEqual(at(1), { lue: 480, bande: 0, compacte: false, total: 480, maxLue: 942 });
  assert.deepEqual(at(2), { lue: 480, bande: BANDE, compacte: false, total: 480 + BANDE, maxLue: 700 });
  // 480 + 2 x 168 = 816 > 1024 - 260 : les bandes perdent leur message.
  assert.deepEqual(at(3), { lue: 480, bande: BANDE_COMPACTE, compacte: true, total: 480 + 2 * 64, maxLue: 636 });
  assert.deepEqual(at(4), { lue: 480, bande: BANDE_COMPACTE, compacte: true, total: 480 + 3 * 64, maxLue: 572 });
  // Elargie a 700, la fiche lue les garde ; c'est la bande qui cede.
  assert.deepEqual(at(2, 700), { lue: 700, bande: BANDE_COMPACTE, compacte: true, total: 764, maxLue: 700 });
});

test("D5 disposition a 1440 et 2560 : quatre fiches tiennent avec le message des bandes", () => {
  assert.equal(disposition({ n: 4, largeur: 480, dispo: 1440 }).compacte, false);
  assert.equal(disposition({ n: 4, largeur: 480, dispo: 1440 }).total, 480 + 3 * BANDE);
  assert.equal(disposition({ n: 4, largeur: 480, dispo: 2560 }).compacte, false);
  assert.equal(disposition({ n: 1, largeur: 5000, dispo: 1440 }).lue, Math.floor(1440 * 0.92), "une fiche seule s'arrete a 92 %");
  assert.equal(disposition({ n: 1, largeur: 100, dispo: 1440 }).lue, LARGEUR_MIN, "jamais sous 380");
  assert.deepEqual(disposition({ n: 0, largeur: 480, dispo: 1440 }).total, 0);
});

test("D6 disposition, propriete : la fiche lue garde la largeur demandee (bornee), le fond reste vu, rien sous 380", () => {
  let cas = 0;
  for (const dispo of [1024, 1100, 1280, 1440, 1920, 2560]) {
    for (let n = 1; n <= MAX_FICHES; n++) {
      for (let largeur = 300; largeur <= 2600; largeur += 37) {
        const p = disposition({ n, largeur, dispo });
        cas += 1;
        assert.ok(p.lue >= LARGEUR_MIN, `lue >= 380 (${dispo}, n=${n}, ${largeur})`);
        assert.equal(p.lue, Math.min(Math.max(largeur, LARGEUR_MIN), p.maxLue), "la fiche lue n'est jamais reduite par les bandes");
        assert.equal(p.total, p.lue + (n - 1) * p.bande);
        if (n > 1) assert.ok(p.total <= dispo - FOND_VISIBLE, `260 px de fond restent vus (${dispo}, n=${n}, ${largeur})`);
        else assert.ok(p.total <= dispo * 0.96);
      }
    }
  }
  // Une preuve portant sur zero cas doit echouer, pas passer (regle 9).
  assert.ok(cas > 1000, `la propriete a porte sur ${cas} dispositions`);
});

test("D9 reglages (lot 2d) : 900 quand la place le permet ; a l'etroit, les bandes cedent d'abord, puis les reglages", () => {
  // Le panneau passe LARGEUR_REGLAGES comme largeur demandee tant que les
  // reglages de la fiche lue sont ouverts : la meme arithmetique decide, donc
  // les memes bornes (fond vu, poignee, jamais sous 380).
  const at = (n, dispo) => disposition({ n, largeur: LARGEUR_REGLAGES, dispo });
  assert.equal(LARGEUR_REGLAGES, 900, "la largeur de la maquette (SETW, l.455)");
  assert.deepEqual(at(1, 1440), { lue: 900, bande: 0, compacte: false, total: 900, maxLue: 1324 });
  assert.deepEqual(at(2, 1440), { lue: 900, bande: BANDE, compacte: false, total: 900 + BANDE, maxLue: 1116 });
  // A trois, 900 + 2 x 168 depasse 1440 - 260 : les bandes perdent leur message, les reglages gardent 900.
  assert.deepEqual(at(3, 1440), { lue: 900, bande: BANDE_COMPACTE, compacte: true, total: 900 + 2 * BANDE_COMPACTE, maxLue: 1052 });
  assert.deepEqual(at(4, 2560), { lue: 900, bande: BANDE, compacte: false, total: 900 + 3 * BANDE, maxLue: 2108 });
  // 1024 : seuls, les reglages ont leurs 900 ; accompagnes, ils cedent jusqu'a la borne de la poignee.
  assert.deepEqual(at(1, 1024), { lue: 900, bande: 0, compacte: false, total: 900, maxLue: 942 });
  assert.deepEqual(at(2, 1024), { lue: 700, bande: BANDE_COMPACTE, compacte: true, total: 764, maxLue: 700 });
  assert.deepEqual(at(4, 1024), { lue: 572, bande: BANDE_COMPACTE, compacte: true, total: 764, maxLue: 572 });
});

test("D7 persistance : aller-retour, agents inconnus retires, doublons, quatre au plus, defauts", () => {
  const d = ouvrir("vigie", "claudette");
  const brut = serialiserDock(d, 612.4);
  assert.deepEqual(JSON.parse(brut), { agents: ["vigie", "claudette"], agent: "claudette", width: "612px" });
  assert.deepEqual(lireDock(brut, ["vigie", "claudette"]), { dock: d, largeur: 612 });

  assert.deepEqual(lireDock(brut, ["vigie"]).dock, { ouverts: ["vigie"], lue: "vigie" }, "un agent disparu ne revient pas");
  const doublons = JSON.stringify({ agents: ["a", "a", "b", "c", "d", "e"], agent: "e", width: "500px" });
  assert.deepEqual(lireDock(doublons, "abcde".split("")).dock, { ouverts: ["a", "b", "c", "d"], lue: "d" });
  assert.deepEqual(lireDock(JSON.stringify({ agent: "a" }), ["a"]).dock, { ouverts: ["a"], lue: "a" }, "format de la maquette a une cle");

  for (const casse of [null, "", "{", "42", "[]", JSON.stringify({ agents: "a" })]) {
    const r = lireDock(casse, ["a"]);
    assert.equal(r.largeur, LARGEUR_DEFAUT);
    assert.deepEqual(r.dock.ouverts, []);
  }
  assert.equal(lireDock(JSON.stringify({ agents: [], width: "120px" }), []).largeur, LARGEUR_DEFAUT, "une largeur sous 380 retombe sur le defaut");
  assert.equal(cleDock("/home/x/ws"), "berlioz.apanel:/home/x/ws");
  assert.equal(cleDock(null), "berlioz.apanel:defaut");
});

test("D8 dernier message d'une bande : qui parle, et jamais un texte invente", () => {
  assert.equal(dernierMessage([]), null);
  assert.equal(dernierMessage(undefined), null);
  assert.deepEqual(dernierMessage([{ role: "user", text: " Trouve la cause. ", at: "t1" }]), {
    qui: "toi",
    texte: "Trouve la cause.",
    nature: "text",
    at: "t1",
  });
  assert.equal(dernierMessage([{ role: "assistant", text: "", kind: "photo", at: "t" }]).texte, "Photo");
  assert.equal(
    dernierMessage([{ role: "user", text: "", kind: "voice", transcription: { state: "done", text: "le log" }, at: "t" }]).texte,
    "le log",
  );
  assert.equal(
    dernierMessage([{ role: "user", text: "", kind: "voice", transcription: { state: "pending" }, at: "t" }]).texte,
    "Vocal",
    "une transcription en attente ne se lit pas comme un texte",
  );
  const pair = dernierMessage([
    { role: "peer", text: "", at: "t", peer: { from: "a", to: "b", fromNom: "Claudette", toNom: "Jarvis", direction: "emission", type: "info" } },
  ]);
  assert.deepEqual(pair, { qui: "pair", texte: "Claudette → Jarvis", nature: "pair", at: "t" });
});
