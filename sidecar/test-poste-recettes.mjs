// VECTEUR test-poste-recettes (Lot 5 POSTE DE TRAVAIL - recettes apprises, 07/09).
//
// G8 : une recette ne NAIT que d'une sequence de gestes ENTIEREMENT ok. Levier
//      recette-nait-dun-echec (la sequence inclut un echec) -> le vecteur qui exige
//      "refus quand la sequence finit sur un echec" ROUGIT.
// G9 : la carte ne SURFACE que les recettes actives dont tous les outils sont montes
//      (jamais froide/douteuse/indisponible). Levier recette-froide-surfacee -> ROUGIT.
// Fondation G10' (PR b) : lireRecettes est DEFENSIF (fichier casse -> [] + invalide,
// jamais un plantage du montage).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  kebab, idUnique, gabariserVerbe, consignerRecette, recettesPourCarte,
  formaterSectionRecettes, lireRecettes, ecrireRecettes, PLAFOND_RECETTES,
  validerRecette, rejouerRecette, refroidirRecettes, REFROID_JOURS, MAX_ECHECS,
} from "./src/poste/recettes.mjs";
import { formaterCarte } from "./src/poste/carte.mjs";
import { OUTILS_POSTE, OUTILS_POSTE_COURTS } from "./src/poste/serveur.mjs";

const jrnOk = [
  { ts: "t1", slug: "jarvis", verbe: "fenetres", ok: true },
  { ts: "t2", slug: "jarvis", verbe: "arbre", ok: true },
  { ts: "t3", slug: "jarvis", verbe: "fenetre_texte", ok: true },
];
const jrnEchec = [...jrnOk, { ts: "t4", slug: "jarvis", verbe: "saisir", ok: false }];

// --- pur : kebab, id, gabarisation ---
{
  assert.equal(kebab("Lire le corps d'un document"), "lire-le-corps-d-un-document", "kebab");
  assert.equal(idUnique("a", ["a", "a-2"]), "a-3", "id collision");
  assert.deepEqual(gabariserVerbe("nav_cliquer"), { outil: "poste_nav_cliquer", args: { ref: "<ref>" } }, "gabarit nav_cliquer");
  assert.equal(gabariserVerbe("verbe-bidon"), null, "gabarit inconnu -> null");
  console.log("OK pur (kebab, id, gabarit)");
}

// --- preapprobation + short names ---
{
  for (const t of ["poste_recette_consigner", "poste_recette_lire", "poste_recette_rejouee"]) {
    assert.ok(OUTILS_POSTE.includes(`mcp__poste__${t}`), `outil pre-approuve : ${t}`);
  }
  assert.equal(OUTILS_POSTE.length, 20, "20 outils poste pre-approuves (17 + 3 recette)");
  assert.ok(OUTILS_POSTE_COURTS.includes("poste_fenetres") && OUTILS_POSTE_COURTS.includes("poste_recette_lire"), "noms courts");
  console.log("OK preapprobation + noms courts");
}

// --- lireRecettes DEFENSIF (fondation G10') : fichier casse -> [] + invalide, pas de crash ---
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "poste-rec-"));
  try {
    assert.deepEqual(lireRecettes(dir, "x").recettes, [], "absent -> []");
    fs.mkdirSync(path.join(dir, "poste-recettes"), { recursive: true });
    fs.writeFileSync(path.join(dir, "poste-recettes", "x.json"), "{ casse", "utf8");
    const l = lireRecettes(dir, "x");
    assert.equal(l.recettes.length, 0, "JSON casse -> [] (pas de crash)");
    assert.equal(l.invalide, true, "invalide signale (fondation G10')");
    const rec = [{ id: "a", tache: "A", etapes: [{ outil: "poste_fenetres", args: {} }], etat: "active" }];
    ecrireRecettes(dir, "y", rec);
    assert.deepEqual(lireRecettes(dir, "y").recettes, rec, "round-trip ecrire/lire");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  console.log("OK lireRecettes defensif + round-trip");
}

// --- G8 : naissance SEULEMENT d'une sequence ok. FALSIFIE par recette-nait-dun-echec ---
{
  // temoins toujours verts : refus journal vide + plafond
  assert.equal(consignerRecette({ slug: "jarvis", tache: "T", journalEntries: [] }).ok, false, "refus journal vide (pas de recette vide)");
  const plein = Array.from({ length: PLAFOND_RECETTES }, (_, i) => ({ id: "r" + i, tache: "t", etapes: [] }));
  assert.equal(consignerRecette({ slug: "jarvis", tache: "T", journalEntries: jrnOk, recettesExistantes: plein }).ok, false, "refus plafond 30");

  // naissance normale (temoin positif)
  const rOk = consignerRecette({ slug: "jarvis", tache: "Lire un doc", journalEntries: jrnOk });
  assert.equal(rOk.ok, true, "naissance sur sequence ok");
  assert.deepEqual(rOk.recette.etapes.map((e) => e.outil), ["poste_fenetres", "poste_arbre", "poste_fenetre_texte"], "etapes gabarisees dans l'ordre");
  assert.equal(rOk.recette.etat, "active", "nee active");

  // G8 : sequence finissant sur echec -> REFUS. defensif : l'echec porte une raison.
  const rE = consignerRecette({ slug: "jarvis", tache: "T", journalEntries: jrnEchec });
  if (!rE.ok) assert.ok(typeof rE.raison === "string" && rE.raison.length > 0, "refus explicite (raison)");
  assert.equal(rE.ok, false,
    "G8 : une recette ne nait PAS d'une sequence finissant sur un echec (falsifie par recette-nait-dun-echec)");
  console.log("OK G8 naissance");
}

// --- G9 : carte = actives + outils montes seulement. FALSIFIE par recette-froide-surfacee ---
{
  const recs = [
    { id: "a", tache: "A", etat: "active", rejouee: 5, etapes: [{ outil: "poste_fenetres" }] },
    { id: "f", tache: "F", etat: "froide", rejouee: 9, etapes: [{ outil: "poste_fenetres" }] },
    { id: "d", tache: "D", etat: "douteuse", rejouee: 9, etapes: [{ outil: "poste_fenetres" }] },
    { id: "u", tache: "U", etat: "active", rejouee: 9, etapes: [{ outil: "poste_outil_absent" }] },
  ];
  const surf = recettesPourCarte(recs, OUTILS_POSTE_COURTS);
  assert.ok(surf.some((r) => r.id === "a"), "temoin : l'active montee EST surfacee");
  assert.ok(!surf.some((r) => r.id === "u"), "outil non monte -> non surface (meme regle que G4)");
  assert.ok(!surf.some((r) => r.id === "f" || r.id === "d"),
    "G9 : ni froide ni douteuse surfacee (falsifie par recette-froide-surfacee)");

  const section = formaterSectionRecettes(surf);
  // "section rendue" tolere l'id present OU absent : il ne doit PAS etre le discriminant
  // du levier (sinon le rouge sous recette-section-sans-id porterait un message ambigu).
  assert.ok(/RECETTES DE CET AGENT/.test(section) && /- (\[a\] )?A\b/.test(section), "section rendue");
  // Lot 5c : la section DOIT porter l'id (pour poste_recette_rejouee {id}) et la
  // consigne de signaler le rejeu. Temoin ; le levier recette-section-sans-id retire
  // l'id -> CETTE assertion ROUGIT (l'agent rejoue alors sans pouvoir compter).
  assert.ok(section.includes("[a]"),
    "temoin : la section affiche l'id de la recette (falsifie par recette-section-sans-id)");
  assert.ok(/poste_recette_rejouee \{id, ok\}/.test(section),
    "temoin : la consigne demande d'appeler poste_recette_rejouee {id, ok} apres un rejeu");
  assert.ok(/RECETTES DE CET AGENT/.test(formaterCarte([{ titre: "x", texte: "y" }], section)), "la carte porte la section");
  console.log("OK G9 surfacage + consigne rejeu (id + poste_recette_rejouee)");
}

// --- PR (b) rejeu : compteurs, 2 echecs -> douteuse, froide rejouee -> active ---
{
  const base = [{ id: "r", tache: "t", etapes: [{ outil: "poste_fenetres" }], etat: "active", rejouee: 0, echecs: 0 }];
  let s = rejouerRecette(base, "r", true);
  assert.equal(s.recette.rejouee, 1, "rejouee++");
  assert.ok(s.recette.dernier_rejeu, "dernier_rejeu pose");
  s = rejouerRecette(s.recettes, "r", false);
  s = rejouerRecette(s.recettes, "r", false);
  assert.equal(s.recette.etat, "douteuse", `${MAX_ECHECS} echecs -> douteuse (sort de la carte)`);
  assert.equal(rejouerRecette(base, "absent", true).ok, false, "id inconnu -> refus");
  const froide = [{ id: "f", tache: "t", etapes: [{ outil: "poste_fenetres" }], etat: "froide", rejouee: 3 }];
  assert.equal(rejouerRecette(froide, "f", true).recette.etat, "active", "froide rejouee ok -> active (ressert)");
  console.log("OK rejeu (compteurs, douteuse, froide->active)");
}

// --- PR (b) refroidissement au montage : 30j sans rejeu -> froide, rien supprime ---
{
  const vieux = new Date(Date.now() - (REFROID_JOURS + 1) * 864e5).toISOString();
  const recent = new Date().toISOString();
  const rr = refroidirRecettes([
    { id: "v", tache: "t", etapes: [], etat: "active", nee_le: vieux },
    { id: "n", tache: "t", etapes: [], etat: "active", dernier_rejeu: recent },
    { id: "d", tache: "t", etapes: [], etat: "douteuse", nee_le: vieux },
  ]);
  assert.equal(rr.change, true, "un etat a change");
  assert.equal(rr.recettes.find((r) => r.id === "v").etat, "froide", "active vieille -> froide");
  assert.equal(rr.recettes.find((r) => r.id === "n").etat, "active", "active recente reste active");
  assert.equal(rr.recettes.find((r) => r.id === "d").etat, "douteuse", "douteuse inchangee");
  assert.equal(rr.recettes.length, 3, "rien supprime");
  console.log("OK refroidissement");
}

// --- G10' : un fichier ALTERE (outil inconnu) est rendu INDISPONIBLE avec raison,
//     jamais charge en silence comme actif. FALSIFIE par recette-fichier-altere-charge. ---
{
  assert.equal(validerRecette({ id: "a", tache: "t", etapes: [{ outil: "poste_bidon" }] }, OUTILS_POSTE_COURTS).ok, false, "validerRecette : outil inconnu -> ko");
  assert.equal(validerRecette({ id: "a", tache: "t", etapes: [{ outil: "poste_fenetres" }] }, OUTILS_POSTE_COURTS).ok, true, "validerRecette : ok");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "poste-recg10-"));
  try {
    ecrireRecettes(dir, "z", [
      { id: "ok", tache: "OK", etapes: [{ outil: "poste_fenetres" }], etat: "active" },
      { id: "bad", tache: "BAD", etapes: [{ outil: "poste_bidon" }], etat: "active" },
    ]);
    const l = lireRecettes(dir, "z", { outilsConnus: OUTILS_POSTE_COURTS });
    const bad = l.recettes.find((r) => r.id === "bad");
    assert.equal(l.recettes.find((r) => r.id === "ok").etat, "active", "la valide reste active");
    if (bad.etat === "indisponible") assert.ok(bad.indispo_raison, "raison portee");
    assert.equal(bad.etat, "indisponible",
      "G10' : un fichier altere (outil inconnu) est rendu INDISPONIBLE, jamais 'active' en silence (falsifie par recette-fichier-altere-charge)");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  console.log("OK G10' fichier altere");
}

console.log("\ntest-poste-recettes : TOUT VERT");
