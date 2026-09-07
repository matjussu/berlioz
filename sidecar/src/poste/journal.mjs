// POSTE DE TRAVAIL - journal des actions, DETENU par le superviseur.
//
// Motif identique a l'identite d'expediteur du bus et a l'attribution des
// ecritures de projet : l'agent NE CHOISIT PAS a qui son action est imputee.
// Le `slug` est pose par le superviseur depuis le canal IPC, jamais par l'agent.
// Sans cela le journal cesserait d'etre une preuve.
//
// Format NDJSON append-only. C'est la SEULE trace des actions du poste : decision
// Matteo "aucun garde-fou d'approbation, mais un journal des actions".

import fs from "node:fs";
import path from "node:path";

export function cheminJournalPoste(workspaceDir) {
  return path.join(workspaceDir, "poste-journal.ndjson");
}

/**
 * Ecrit UNE ligne de journal. `entree` doit deja porter le slug impose et le
 * verbe ; on y ajoute l'horodatage. Append synchrone : une action journalisee
 * l'est avant que le superviseur ne rende la main a l'agent (support de G2 au
 * Lot 2 : journal AVANT execution pour paliers 3 et 5).
 */
export function journaliserPoste(workspaceDir, entree) {
  const ligne = JSON.stringify({ ts: new Date().toISOString(), ...entree }) + "\n";
  fs.appendFileSync(cheminJournalPoste(workspaceDir), ligne, "utf8");
}

/** Relit les dernieres lignes du journal (pour l'ecran / un poste_journal futur). */
export function lireJournalPoste(workspaceDir, { max = 200 } = {}) {
  const p = cheminJournalPoste(workspaceDir);
  if (!fs.existsSync(p)) return [];
  const lignes = fs.readFileSync(p, "utf8").trim().split("\n").filter(Boolean);
  return lignes.slice(-max).map((l) => {
    try { return JSON.parse(l); } catch { return { brut: l }; }
  });
}
