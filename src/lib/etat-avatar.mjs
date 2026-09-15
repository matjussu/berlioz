// L'ETAT D'AVATAR D'UN AGENT : une seule regle pour les surfaces qui le dessinent -
// ligne de flotte, bande du dock, en-tete de fiche, ecran d'etat.
//
// Micro-fix de l'ordre 2026-09-15-2053 (point de la revue de #213, relaye par Jarvis
// le 15/09 a 23h49 ; perimetre tranche avec lui le 16/09 vers 00h12). Mesure, code
// lu sur main 7361161 : la flotte rendait "pause" (filet plein, gris .7) pour un
// agent en pause, et l'ecran d'etat, l'en-tete de fiche et la bande du dock rendaient
// "arrete" (tirets, gris .45) pour le MEME agent - un endormi et un agent en file
// ont le statut brut STOPPED (etat-agent.mjs). Deux signes pour un seul etat.
//
// La regle est celle de la flotte, deployee, et elle se DERIVE de etatLigne
// (flotte.mjs, lu ici, jamais modifie) : une demande qui attend passe devant tout ;
// les etats de ETATS_PAUSE (arrete, endormi, erreur) se dessinent "pause" ; tout le
// reste, en file compris, "actif". L'erreur reste distincte par son libelle et sa
// puce, et reste "coupee" pour la transition debranche (transitionLigne) : l'avatar
// statique dit seulement que l'agent ne tourne pas.
//
// FALSIFICATION regle 9, levier INJECTE par chaque surface (uiSabotage est
// localStorage-only, donc inerte en node) : `avatar-pause-dessine-disponible` - un
// agent en pause se dessine "actif", on le croirait pret. Injecte PAR SURFACE et non
// dans AgentAvatar : sous le levier, une surface qui ne passerait pas par cette regle
// resterait en pause, et son temoin le verrait.

import { ETATS_PAUSE } from "./flotte.mjs";

/**
 * @param {string | null} etat  un etat de ligne, tel que le rend etatLigne
 * @param {{ sabote?: boolean }} [o]
 * @returns {"attente" | "pause" | "actif"}
 */
export function etatAvatar(etat, { sabote = false } = {}) {
  if (etat === "attente") return "attente";
  if (ETATS_PAUSE.includes(etat)) return sabote ? "actif" : "pause";
  return "actif";
}
