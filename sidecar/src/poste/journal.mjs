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
import { sabotaged } from "../sabotage.mjs";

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

/**
 * G2 (Lot 2, paliers 4-5) : ecrit la ligne AVANT le geste et rend {ok} pour que
 * l'appelant REFUSE le geste si le journal echoue. Le levier `poste-journal-coupe`
 * fait echouer l'ecriture sans toucher le disque -> {ok:false, raison} -> le geste
 * doit refuser (le vecteur qui exige "journal ok => geste execute" rougit).
 * @returns {{ok:boolean, raison?:string}}
 */
export function journalAvantGeste(workspaceDir, entree) {
  if (sabotaged("poste-journal-coupe")) {
    return { ok: false, raison: "ecriture du journal coupee (sabotage poste-journal-coupe)" };
  }
  try {
    journaliserPoste(workspaceDir, { ...entree, avant: true });
    return { ok: true };
  } catch (e) {
    return { ok: false, raison: String(e?.message ?? e) };
  }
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

/** Projette une entree de journal pour l'ECRAN (Lot 4) : agent, geste, cible,
 *  horodatage, statut. Le statut distingue l'intention (journal AVANT le geste,
 *  G2) du resultat (ok/echec). Champs stables pour la surface lecture seule. */
export function projeterLigneEcran(e) {
  const statut = e.avant ? "intention" : e.ok === true ? "ok" : e.ok === false ? "echec" : "?";
  return {
    ts: e.ts ?? null,
    agent: e.slug ?? "?",
    palier: e.palier ?? null,
    geste: e.verbe ?? "?",
    cible: e.cible ?? null,
    statut,
    detail: e.detail ?? null,
  };
}

/**
 * Lit le journal du disque et le projette pour la SURFACE (Lot 4). G (regle 9) :
 * ce que l'ecran affiche EST ce qui est sur le disque. Le levier
 * `poste-journal-ecran-vide` rend une liste VIDE alors que le fichier a des
 * lignes -> la surface afficherait un journal vide sur un disque plein, et le
 * vecteur qui exige "l'ecran = le disque" ROUGIT.
 */
export function lireJournalPourEcran(workspaceDir, { max = 200 } = {}) {
  if (sabotaged("poste-journal-ecran-vide")) return [];
  return lireJournalPoste(workspaceDir, { max }).map(projeterLigneEcran);
}
