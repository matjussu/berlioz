// Vecteurs de l'ouverture d'un asset dans l'application du systeme.
// Usage : node --test src/lib/ouverture-asset.test.mjs
//
// LE LEVIER ET CE QU'IL DOIT FAIRE ROUGIR (regle 9) :
//   ROSTER_SABOTAGE=open-echec-silencieux -> E1, E2, E3, E4 ROUGISSENT
//
// Ce levier porte le defaut MESURE le 10/09/2026 : le clic d'ouverture etait
// enveloppe dans un `catch {}` vide, et il echouait de deux facons a la fois
// (permission open_path non accordee, chemin POSIX non traduit) sans qu'aucun
// message ne remonte. Un echec muet est indistinguable d'un succes ; c'est ce
// qui a permis a la panne de vivre sans etre vue.

import { test } from "node:test";
import assert from "node:assert/strict";
import { ouvrirAsset } from "./ouverture-asset.mjs";

// Le composant INJECTE les leviers (uiSabotage est localStorage-only, donc
// inerte sous node) : le test les passe a la main, au meme endroit.
const actifs = new Set((process.env.ROSTER_SABOTAGE ?? "").split(",").map((s) => s.trim()));
const LEVIERS = { echecSilencieux: actifs.has("open-echec-silencieux") };

const okChemin = (chemin) => async () => ({ ok: true, chemin, traduit: true });
const neJamaisOuvrir = async () => {
  throw new Error("ouvrirChemin ne devait pas etre appele");
};

test("S1 : le chemin rendu par le moteur est celui qu'on ouvre", async () => {
  const vus = [];
  const r = await ouvrirAsset(
    {
      demanderChemin: okChemin("\\\\wsl.localhost\\Ubuntu\\home\\m\\note.pdf"),
      ouvrirChemin: async (c) => void vus.push(c),
    },
    LEVIERS,
  );
  assert.equal(r.ouvert, true);
  assert.equal(r.message, null);
  assert.deepEqual(vus, ["\\\\wsl.localhost\\Ubuntu\\home\\m\\note.pdf"]);
});

test("E1 : le moteur n'a pas su traduire -> on le DIT, et on n'ouvre rien", async () => {
  const r = await ouvrirAsset(
    {
      demanderChemin: async () => ({ ok: false, raison: "traduction du chemin impossible" }),
      ouvrirChemin: neJamaisOuvrir,
    },
    LEVIERS,
  );
  assert.equal(r.ouvert, false, "un refus du moteur n'est pas une ouverture");
  assert.match(r.message ?? "", /traduction du chemin impossible/i);
});

test("E2 : l'hote refuse d'ouvrir -> on le DIT (c'est la branche de la permission manquante)", async () => {
  const r = await ouvrirAsset(
    {
      demanderChemin: okChemin("C:\\docs\\note.pdf"),
      ouvrirChemin: async () => {
        throw new Error("opener.open_path not allowed");
      },
    },
    LEVIERS,
  );
  assert.equal(r.ouvert, false);
  assert.match(r.message ?? "", /n'a pas ouvert le fichier/i);
  assert.match(r.message ?? "", /not allowed/);
});

test("E3 : le moteur ne repond pas -> on le DIT", async () => {
  const r = await ouvrirAsset(
    {
      demanderChemin: async () => {
        throw new Error("transport ferme");
      },
      ouvrirChemin: neJamaisOuvrir,
    },
    LEVIERS,
  );
  assert.equal(r.ouvert, false);
  assert.match(r.message ?? "", /moteur n'a pas repondu/i);
});

test("E4 : un ok sans chemin n'est pas une ouverture", async () => {
  const r = await ouvrirAsset(
    { demanderChemin: async () => ({ ok: true }), ouvrirChemin: neJamaisOuvrir },
    LEVIERS,
  );
  assert.equal(r.ouvert, false);
  assert.match(r.message ?? "", /pas rendu de chemin/i);
});

test("M1 : un refus SANS raison produit quand meme un message (jamais une chaine vide)", async () => {
  const r = await ouvrirAsset(
    { demanderChemin: async () => ({ ok: false }), ouvrirChemin: neJamaisOuvrir },
    LEVIERS,
  );
  // Sous le levier, r.ouvert vaut true et le message est null : c'est le cas
  // que E1-E4 attrapent. Hors levier, la seule chose interdite est un message
  // vide, qui se lirait comme un succes.
  if (!LEVIERS.echecSilencieux) {
    assert.equal(r.ouvert, false);
    assert.ok((r.message ?? "").length > 0, "une raison absente ne doit pas rendre un message vide");
  }
});
