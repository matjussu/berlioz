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
//
// Depuis l'ordre 2026-09-10-1908, c'est le MOTEUR qui ouvre : ce module ne
// fournit plus qu'un acces au verbe. La propriete gardee, elle, n'a pas bouge.

import { test } from "node:test";
import assert from "node:assert/strict";
import { ouvrirAsset } from "./ouverture-asset.mjs";

// Le composant INJECTE les leviers (uiSabotage est localStorage-only, donc
// inerte sous node) : le test les passe a la main, au meme endroit.
const actifs = new Set((process.env.ROSTER_SABOTAGE ?? "").split(",").map((s) => s.trim()));
const LEVIERS = { echecSilencieux: actifs.has("open-echec-silencieux") };

test("S1 : le moteur a lance l'ouverture -> succes, et rien a dire", async () => {
  const r = await ouvrirAsset(
    {
      demanderOuverture: async () => ({
        ok: true,
        lance: true,
        chemin: "\\\\wsl.localhost\\Ubuntu\\home\\m\\note.pdf",
        traduit: true,
      }),
    },
    LEVIERS,
  );
  assert.equal(r.ouvert, true);
  assert.equal(r.message, null);
});

test("E1 : le moteur n'a pas su traduire -> on le DIT", async () => {
  const r = await ouvrirAsset(
    { demanderOuverture: async () => ({ ok: false, raison: "traduction du chemin impossible" }) },
    LEVIERS,
  );
  assert.equal(r.ouvert, false, "un refus du moteur n'est pas une ouverture");
  assert.match(r.message ?? "", /traduction du chemin impossible/i);
});

test("E2 : le lancement a echoue cote moteur -> on le DIT", async () => {
  const r = await ouvrirAsset(
    { demanderOuverture: async () => ({ ok: false, raison: "lancement impossible : spawn ENOENT" }) },
    LEVIERS,
  );
  assert.equal(r.ouvert, false);
  assert.match(r.message ?? "", /lancement impossible/i);
});

test("E3 : le moteur ne repond pas -> on le DIT", async () => {
  const r = await ouvrirAsset(
    {
      demanderOuverture: async () => {
        throw new Error("transport ferme");
      },
    },
    LEVIERS,
  );
  assert.equal(r.ouvert, false);
  assert.match(r.message ?? "", /moteur n'a pas repondu/i);
});

test("E4 : un ok QUI N'A RIEN LANCE n'est pas une ouverture", async () => {
  // La forme degeneree la plus facile a laisser passer : un objet qui a l'air
  // bon (`ok: true`) mais qui ne porte pas l'ACTE. Sans ce vecteur, un verbe
  // qui validerait le chemin sans jamais ouvrir passerait pour un succes.
  const r = await ouvrirAsset(
    { demanderOuverture: async () => ({ ok: true, chemin: "C:\\docs\\note.pdf" }) },
    LEVIERS,
  );
  assert.equal(r.ouvert, false);
  assert.match(r.message ?? "", /n'a pas lance/i);
});

test("M1 : un refus SANS raison produit quand meme un message (jamais une chaine vide)", async () => {
  const r = await ouvrirAsset({ demanderOuverture: async () => ({ ok: false }) }, LEVIERS);
  // Sous le levier, r.ouvert vaut true et le message est null : c'est le cas
  // que E1-E4 attrapent. Hors levier, la seule chose interdite est un message
  // vide, qui se lirait comme un succes.
  if (!LEVIERS.echecSilencieux) {
    assert.equal(r.ouvert, false);
    assert.ok((r.message ?? "").length > 0, "une raison absente ne doit pas rendre un message vide");
  }
});
