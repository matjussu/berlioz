// POSTE DE TRAVAIL - decision d'un geste des paliers 4-5 (Lot 2).
//
// PURE et testable a sec : la garde catastrophe (plancher) et G2 (journal AVANT
// le geste, refus si le journal echoue) se decident ici, sans I/O ni pont.
//
// G2 (regle 9) : chaque geste des paliers 4-5 ecrit sa ligne de journal AVANT
// d'executer ; si l'ecriture a echoue, le geste REFUSE. Le levier
// `poste-journal-coupe` fait echouer l'ecriture (voir journalAvantGeste) -> la
// decision passe a executer:false -> un vecteur qui exige "journal ok => le geste
// s'execute" ROUGIT.
//
// Garde catastrophe PLANCHER sur `shell` : decision Matteo, il RESTE meme sous
// "aucun garde-fou d'approbation" (c'est un deny de commande destructrice machine,
// pas une approbation). Falsifiable par le levier existant `garde-catastrophe-off`.

import { estCatastrophe } from "../mcp/garde-catastrophe.mjs";
import { sabotaged } from "../sabotage.mjs";

export const VERBES_WINDOWS = new Set([
  "capture", "fenetres", "arbre", "fenetre_texte", "saisir", "invoquer", "lancer", "shell",
]);

// PALIERS 2-3 (Lot 3) : navigateur connecte via l'extension Playwright. Ces verbes
// n'EXECUTENT pas une commande machine : pas de garde catastrophe (elle ne
// s'applique qu'a shell/lancer), mais G2 s'applique - le journal est ecrit AVANT
// chaque geste nav, lectures comprises (regle unique lot 2b). decisionGeste ci-
// dessous ne branche la garde catastrophe que sur shell/lancer : un verbe nav y
// passe donc par la seule porte G2.
export const VERBES_NAV = new Set([
  "nav_ouvrir", "nav_lire", "nav_capture", "nav_cliquer", "nav_saisir", "nav_touche", "nav_onglets",
]);

/**
 * G5 (Lot 2b) : le texte rendu par poste_fenetre_texte est celui du controle,
 * JAMAIS fabrique ni vide sur un controle plein. Le levier `poste-texte-vide`
 * vide le texte d'un resultat pourtant plein -> un vecteur qui exige "texte non
 * vide sur controle plein" ROUGIT. Pur : se falsifie a sec sur le resultat du pont.
 */
export function finaliserTexteFenetre(brut) {
  if (!brut || !brut.ok) return brut; // echec du pont : on passe la raison telle quelle
  const texte = sabotaged("poste-texte-vide") ? "" : (brut.texte ?? "");
  return { ...brut, texte };
}

/**
 * G7 (Lot 3, jumeau de G5) : poste_nav_lire rend l'instantane d'accessibilite
 * REEL, jamais vide sur une page chargee. Le levier `poste-nav-snapshot-vide` vide
 * le texte d'un instantane pourtant plein -> un vecteur qui exige "instantane non
 * vide sur page chargee" ROUGIT. Pur : se falsifie a sec sur le resultat du
 * backend. G7 est un TEMOIN DE PLOMBERIE (il prouve que la couche JS ne vide pas
 * l'instantane) ; la vraie preuve que l'instantane est le bon est la mesure e2e
 * (N refs sur une vraie page).
 */
export function finaliserSnapshotNav(brut) {
  if (!brut || !brut.ok) return brut; // echec du backend : raison telle quelle
  const texte = sabotaged("poste-nav-snapshot-vide") ? "" : (brut.texte ?? "");
  return { ...brut, texte };
}

/**
 * @param {{verbe:string, commande?:string, journalAvant:{ok:boolean, raison?:string}}} arg
 * @returns {{executer:boolean, raison?:string}}
 */
export function decisionGeste({ verbe, commande, journalAvant }) {
  // 1) Garde catastrophe PLANCHER sur les verbes qui EXECUTENT une commande :
  //    shell (PowerShell) ET lancer (subprocess). Une commande lancee est une
  //    commande - "cmd /c rd /s /q C:\" passerait par lancer sinon (audit Jarvis
  //    07/09). Verifie AVANT le journal : une commande catastrophique ne se
  //    journalise pas "faite", elle se refuse.
  if ((verbe === "shell" || verbe === "lancer") && !sabotaged("garde-catastrophe-off")) {
    const motif = estCatastrophe(String(commande ?? ""));
    if (motif) return { executer: false, raison: `garde catastrophe : ${motif}` };
  }
  // 2) G2 : le journal doit avoir ete ecrit AVANT. Sinon, refus.
  if (!journalAvant || !journalAvant.ok) {
    return { executer: false, raison: `journal impossible (${journalAvant?.raison ?? "?"}) - geste refuse (G2)` };
  }
  return { executer: true };
}

/** Resume court de la cible d'un geste, pour la ligne de journal. */
export function cibleGeste(verbe, params = {}) {
  if (verbe === "shell") return String(params.commande ?? "").slice(0, 200);
  if (verbe === "lancer") return String(params.commande ?? "").slice(0, 200);
  if (params.hwnd) return `hwnd=${params.hwnd}${params.texte != null ? " (saisie)" : ""}`;
  if (verbe === "capture") return `monitor=${params.monitor ?? 1}`;
  return "";
}

/** Cible d'un geste NAVIGATEUR, pour la ligne de journal (G2). */
export function cibleGesteNav(verbe, params = {}) {
  switch (verbe) {
    case "nav_ouvrir": return String(params.url ?? "").slice(0, 200);
    case "nav_cliquer": return `ref=${params.ref ?? "?"}${params.element ? ` (${String(params.element).slice(0, 60)})` : ""}`;
    case "nav_saisir": return `ref=${params.ref ?? "?"} (saisie)`;
    case "nav_touche": return `key=${params.touche ?? "?"}`;
    case "nav_onglets": return `onglets:${params.action ?? "?"}${params.index != null ? ` #${params.index}` : ""}`;
    case "nav_lire": return "instantane";
    case "nav_capture": return "capture";
    default: return "";
  }
}
