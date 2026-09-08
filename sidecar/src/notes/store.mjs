// STORE DES NOTES DE L'ACCUEIL - persistance locale (WORKSPACE/notes.json).
//
// Le tableau de bord (lot 2) rend le bloc Notes fonctionnel : ajout, coche,
// suppression, avec persistance entre les sessions. Les notes sont des to-dos
// personnels, locaux a l'app. On les stocke comme les autres etats qui survivent
// au redemarrage : un fichier JSON dans le WORKSPACE du superviseur (meme idiome
// que mobile.json), relu au boot. Le mode "Evenement" du toggle n'entre PAS ici
// (lot 3, OAuth Agenda) : ce store ne connait que des notes.
//
// FALSIFICATION (regle 9). Deux leviers declares dans sabotage.mjs :
//   - notes-write-noop : ecrireNotes ne persiste rien -> une note n'existe plus
//     apres redemarrage. La garantie "une note survit au reboot" doit rougir.
//   - notes-read-vide  : lireNotes rend [] alors que le fichier a des notes ->
//     l'ecran affiche vide sur un disque plein. La garantie "l'ecran reflete le
//     disque" doit rougir.
// Une persistance verte a vide ne prouve rien ; ces leviers l'obligent a echouer.

import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { sabotaged } from "../sabotage.mjs";

/** WORKSPACE/notes.json */
export function cheminNotes(workspaceDir) {
  return path.join(workspaceDir, "notes.json");
}

/** Lecture BRUTE du fichier (interne). Absent ou corrompu -> [] : c'est l'etat
 *  d'une installation neuve, jamais un plantage. NON touchee par le sabotage de
 *  lecture : c'est la verite du disque, dont les mutations ont besoin pour ne pas
 *  se perdre. */
function lireNotesFichier(workspaceDir) {
  try {
    const data = JSON.parse(fs.readFileSync(cheminNotes(workspaceDir), "utf8"));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

/** Lecture PUBLIQUE : ce que l'ecran voit. Sous notes-read-vide, rend [] meme si
 *  le fichier a des notes - casse volontairement "l'ecran reflete le disque". */
export function lireNotes(workspaceDir) {
  if (sabotaged("notes-read-vide")) return [];
  return lireNotesFichier(workspaceDir);
}

/** Ecriture. mkdir -p + JSON indente + newline final (idiome mobile.json). Sous
 *  notes-write-noop, ne persiste RIEN - casse volontairement la survie au reboot. */
function ecrireNotes(workspaceDir, notes) {
  if (sabotaged("notes-write-noop")) return;
  fs.mkdirSync(workspaceDir, { recursive: true });
  fs.writeFileSync(cheminNotes(workspaceDir), JSON.stringify(notes, null, 2) + "\n", "utf8");
}

/** Ajoute une note (mode NOTE). Le texte est nettoye ; vide -> refuse (null). */
export function ajouterNote(workspaceDir, texte) {
  const t = String(texte ?? "").trim();
  if (!t) return null;
  const note = { id: randomUUID(), texte: t, fait: false, cree: new Date().toISOString() };
  ecrireNotes(workspaceDir, [...lireNotesFichier(workspaceDir), note]);
  return note;
}

/** Bascule l'etat coche/decoche d'une note. Rend la note modifiee, ou null. */
export function basculerNote(workspaceDir, id) {
  const notes = lireNotesFichier(workspaceDir);
  let modifiee = null;
  const suivantes = notes.map((n) => {
    if (n.id !== id) return n;
    modifiee = { ...n, fait: !n.fait };
    return modifiee;
  });
  if (modifiee) ecrireNotes(workspaceDir, suivantes);
  return modifiee;
}

/** Supprime une note. Rend { id } si retiree, null si absente. */
export function retirerNote(workspaceDir, id) {
  const notes = lireNotesFichier(workspaceDir);
  const suivantes = notes.filter((n) => n.id !== id);
  if (suivantes.length === notes.length) return null;
  ecrireNotes(workspaceDir, suivantes);
  return { id };
}
