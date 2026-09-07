// VECTEUR test-poste-fenetre-texte (Lot 2b). G5 : le texte rendu par
// poste_fenetre_texte est celui du controle, JAMAIS fabrique ni vide sur un
// controle plein. finaliserTexteFenetre est pur -> falsifiable a sec.
//   - normal : un resultat plein reste plein, la voie est preservee, un echec du
//     pont passe sa raison telle quelle (pas de fabrication).
//   - poste-texte-vide : le texte d'un resultat plein est vide -> l'assertion
//     "le texte rendu est celui du controle" ROUGIT.
import assert from "node:assert/strict";
import { finaliserTexteFenetre, VERBES_WINDOWS } from "./src/poste/geste.mjs";

// fenetre_texte suit la meme regle que les autres gestes windows (journal, etc.)
assert.ok(VERBES_WINDOWS.has("fenetre_texte"), "fenetre_texte est un geste windows");

// --- G5 : texte fidele. FALSIFIE par poste-texte-vide. ---
{
  const CONTENU = "contenu du document\nligne 2\nligne 3";
  const brutPlein = { ok: true, voie: "wm_gettext_edit", texte: CONTENU, tronque: false, longueur_totale: CONTENU.length };
  const r = finaliserTexteFenetre(brutPlein);

  assert.equal(r.ok, true, "un resultat ok reste ok");
  // TEMOIN POSITIF + assertion falsifiable : sur un controle PLEIN, le texte
  // rendu est exactement celui du controle. Sous poste-texte-vide -> "" -> rouge.
  assert.equal(r.texte, CONTENU,
    "G5 : le texte rendu est celui du controle, jamais vide sur un plein (falsifie par poste-texte-vide)");
  assert.equal(r.voie, "wm_gettext_edit", "la voie est preservee");
  assert.equal(r.longueur_totale, CONTENU.length, "la longueur totale est preservee");

  // Un echec du pont passe sa RAISON telle quelle : pas de texte fabrique.
  const echec = finaliserTexteFenetre({ ok: false, raison: "aucun texte lisible" });
  assert.equal(echec.ok, false, "un echec reste un echec");
  assert.equal(echec.raison, "aucun texte lisible", "la raison est passee, jamais remplacee par du faux texte");
  assert.equal(echec.texte, undefined, "un echec ne fabrique pas de texte");
  console.log("OK G5 texte fidele");
}

console.log("\ntest-poste-fenetre-texte : TOUT VERT");
