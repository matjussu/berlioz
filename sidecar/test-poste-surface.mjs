// VECTEUR test-poste-surface (Lot 4). G : ce que l'ecran affiche EST ce qui est
// sur le disque. La derivation lireJournalPourEcran lit poste-journal.ndjson et
// le projette ; le levier `poste-journal-ecran-vide` rend une liste VIDE alors
// que le fichier a des lignes -> l'ecran mentirait (journal vide sur disque
// plein) -> ce vecteur ROUGIT.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { journaliserPoste, journalAvantGeste, lireJournalPourEcran, projeterLigneEcran } from "./src/poste/journal.mjs";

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

// --- G : l'ecran = le disque. FALSIFIE par poste-journal-ecran-vide. ---
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "poste-surface-"));
  try {
    journalAvantGeste(dir, { slug: "jarvis", palier: "windows", verbe: "saisir", cible: "hwnd=42" });
    journaliserPoste(dir, { slug: "jarvis", palier: "windows", verbe: "saisir", cible: "hwnd=42", ok: true });
    journaliserPoste(dir, { slug: "cm", palier: "web", verbe: "web_lire", cible: "http://x", ok: false, detail: "HTTP 500" });

    const surfacee = lireJournalPourEcran(dir);
    const surDisque = fs.readFileSync(path.join(dir, "poste-journal.ndjson"), "utf8").trim().split("\n").filter(Boolean);

    // La surface affiche AUTANT de lignes que le disque en contient (falsifie par
    // poste-journal-ecran-vide, qui rend [] sur un disque plein).
    assert.equal(surfacee.length, surDisque.length,
      "G : l'ecran affiche exactement les lignes du disque (falsifie par poste-journal-ecran-vide)");
    assert.ok(surfacee.length >= 3, "au moins les 3 lignes ecrites");
    // et les champs sont bien ceux du disque
    assert.equal(surfacee[0].agent, "jarvis");
    assert.equal(surfacee[0].statut, "intention"); // le journal AVANT le geste
    assert.equal(surfacee[surfacee.length - 1].agent, "cm");
    assert.equal(surfacee[surfacee.length - 1].statut, "echec");
    assert.equal(surfacee[surfacee.length - 1].detail, "HTTP 500");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log("OK surface = disque");
}

console.log("\ntest-poste-surface : TOUT VERT");
