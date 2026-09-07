// VECTEUR test-poste-surface (Lot 4). G : ce que l'ecran affiche EST ce qui est
// sur le disque. La derivation lireJournalPourEcran lit poste-journal.ndjson et
// le projette ; le levier `poste-journal-ecran-vide` rend une liste VIDE alors
// que le fichier a des lignes -> l'ecran mentirait (journal vide sur disque
// plein) -> ce vecteur ROUGIT.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { journaliserPoste, journalAvantGeste, lireJournalPourEcran, projeterLigneEcran, fusionnerLignesEcran } from "./src/poste/journal.mjs";

// --- projection d'une ligne (pur) ---
{
  const p = projeterLigneEcran({ ts: "T", slug: "jarvis", palier: "windows", verbe: "saisir", cible: "hwnd=1", ok: true });
  assert.equal(p.agent, "jarvis");
  assert.equal(p.geste, "saisir");
  assert.equal(p.statut, "ok");
  assert.equal(projeterLigneEcran({ avant: true, slug: "x", verbe: "shell" }).statut, "intention");
  assert.equal(projeterLigneEcran({ ok: false, slug: "x", verbe: "shell", detail: "boom" }).statut, "echec");
  console.log("OK projection");
}

// --- ecran = disque APRES fusion (Point 4). Le ndjson garde ses 2 ecritures par geste
//     (G2), l'AFFICHAGE fusionne : une ligne par geste. FALSIFIE par poste-journal-
//     ecran-vide (rend [] sur disque plein). ---
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "poste-surface-"));
  try {
    journalAvantGeste(dir, { slug: "jarvis", palier: "windows", verbe: "saisir", cible: "hwnd=42" });
    journaliserPoste(dir, { slug: "jarvis", palier: "windows", verbe: "saisir", cible: "hwnd=42", ok: true });
    journaliserPoste(dir, { slug: "cm", palier: "web", verbe: "web_lire", cible: "http://x", ok: false, detail: "HTTP 500" });

    // Le DISQUE garde ses 2 ecritures pour le saisir + 1 pour web (G2 : le format
    // d'ECRITURE ne bouge PAS - la fusion est A L'AFFICHAGE).
    const surDisque = fs.readFileSync(path.join(dir, "poste-journal.ndjson"), "utf8").trim().split("\n").filter(Boolean);
    assert.equal(surDisque.length, 3, "ndjson intouche : 3 lignes ecrites (intention+ok du saisir, + web)");

    // L'AFFICHAGE fusionne : saisir (intention+ok) -> UNE ligne ok ; web_lire -> une ligne
    // echec. Deux gestes, deux lignes. Sous poste-journal-ecran-vide -> [] (count != 2).
    const surfacee = lireJournalPourEcran(dir);
    assert.equal(surfacee.length, 2,
      "fusion : une ligne par geste (falsifie par poste-journal-ecran-vide qui rend [])");
    assert.equal(surfacee[0].agent, "jarvis");
    assert.equal(surfacee[0].geste, "saisir");
    assert.equal(surfacee[0].statut, "ok", "intention+resultat fusionnes -> statut du resultat");
    assert.equal(surfacee[1].agent, "cm");
    assert.equal(surfacee[1].statut, "echec");
    assert.equal(surfacee[1].detail, "HTTP 500");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log("OK ecran = disque (fusion, ndjson intouche)");
}

// --- FUSION (Point 4) pure : appariement chronologique (pas groupby), en-cours visible,
//     orphelin visible, ligne systeme comme les autres. ---
{
  const p = (e) => projeterLigneEcran(e);
  // 1) WITNESS Jarvis : deux gestes IDENTIQUES successifs (meme cle) -> DEUX lignes.
  const deux = fusionnerLignesEcran([
    p({ ts: "t1", avant: true, slug: "jarvis", verbe: "nav_lire", cible: "instantane" }),
    p({ ts: "t2", ok: true, slug: "jarvis", verbe: "nav_lire", cible: "instantane" }),
    p({ ts: "t3", avant: true, slug: "jarvis", verbe: "nav_lire", cible: "instantane" }),
    p({ ts: "t4", ok: true, slug: "jarvis", verbe: "nav_lire", cible: "instantane" }),
  ]);
  assert.equal(deux.length, 2, "deux gestes identiques consecutifs -> DEUX lignes (pas un groupby)");
  assert.equal(deux[0].ts, "t1", "1re ligne a l'horodatage de la 1re intention");
  assert.equal(deux[1].ts, "t3", "2e ligne a l'horodatage de la 2e intention (FIFO)");
  assert.ok(deux.every((r) => r.statut === "ok"), "les deux sont ok");

  // 2) Geste SANS resultat -> reste VISIBLE en-cours (G14). FALSIFIE par poste-fusion-perd-en-cours.
  const enCours = fusionnerLignesEcran([
    p({ ts: "t1", avant: true, slug: "jarvis", verbe: "shell", cible: "ls" }),
  ]);
  assert.equal(enCours.length, 1, "un geste sans resultat reste VISIBLE (falsifie par poste-fusion-perd-en-cours)");
  assert.equal(enCours[0].statut, "en-cours", "statut en-cours");

  // 3) Resultat SANS intention avant lui (intention hors fenetre max=200) -> ligne autonome VISIBLE.
  const orphelin = fusionnerLignesEcran([
    p({ ts: "t2", ok: true, slug: "jarvis", verbe: "nav_lire", cible: "instantane" }),
  ]);
  assert.equal(orphelin.length, 1, "resultat orphelin (intention hors fenetre) reste VISIBLE, jamais jete");
  assert.equal(orphelin[0].statut, "ok");

  // 4) Ligne SYSTEME (fermeture onglet Welcome) fusionne comme les autres.
  const sys = fusionnerLignesEcran([
    p({ ts: "t1", avant: true, slug: "systeme", verbe: "nav_onglet_menage", cible: "onglet Welcome #1" }),
    p({ ts: "t2", ok: true, slug: "systeme", verbe: "nav_onglet_menage", cible: "onglet Welcome #1" }),
  ]);
  assert.equal(sys.length, 1, "le geste systeme fusionne (intention+resultat -> une ligne)");
  assert.equal(sys[0].agent, "systeme");
  assert.equal(sys[0].statut, "ok");

  console.log("OK fusion (chronologique, en-cours, orphelin, systeme)");
}

console.log("\ntest-poste-surface : TOUT VERT");
