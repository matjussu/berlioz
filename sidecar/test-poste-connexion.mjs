// VECTEUR test-poste-connexion (Lot 3bis, correctif recette Matteo 07/09).
//
// L'ecran "Actions machine" = le disque DES LA CONNEXION, pas seulement apres un
// geste. Le superviseur emet poste.journal au demarrage ; le dev-bridge le RETIENT
// (comme supervisor.ready) et le re-envoie a CHAQUE connexion. Sans ca, une connexion
// sans aucun geste rend la surface vide alors que poste-journal.ndjson a des lignes.
// Levier poste-journal-connexion-coupee : la retention est coupee -> ROUGIT.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { evenementRetenuPourConnexion } from "./src/dev-bridge-retention.mjs";
import { journaliserPoste, lireJournalPourEcran } from "./src/poste/journal.mjs";

{
  // Temoins (toujours verts) : supervisor.ready retenu, un evenement transient non.
  assert.equal(evenementRetenuPourConnexion("supervisor.ready"), true, "supervisor.ready retenu (motif historique)");
  assert.equal(evenementRetenuPourConnexion("agent.log"), false, "un evenement transient n'est PAS retenu");

  // COLD : le disque a des lignes alors qu'AUCUN geste n'a eu lieu dans cette session.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "poste-cnx-"));
  try {
    journaliserPoste(dir, { slug: "jarvis", palier: "windows", verbe: "fenetres", ok: true });
    journaliserPoste(dir, { slug: "jarvis", palier: "windows", verbe: "fenetre_texte", cible: "hwnd=1", ok: true });
    const lignes = lireJournalPourEcran(dir);
    assert.ok(lignes.length >= 2, "le disque a des lignes a montrer (temoin, source de verite)");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }

  // LA garantie : poste.journal est RETENU pour re-envoi a chaque connexion. Sous le
  // levier -> false -> une connexion sans geste ne recoit plus le journal du disque ->
  // l'ecran ment au demarrage -> cette assertion ROUGIT.
  assert.equal(evenementRetenuPourConnexion("poste.journal"), true,
    "l'ecran = le disque A LA CONNEXION : poste.journal re-emis a chaque connexion (falsifie par poste-journal-connexion-coupee)");
  console.log("OK connexion (poste.journal retenu, l'ecran = le disque au demarrage)");
}

console.log("\ntest-poste-connexion : TOUT VERT");
