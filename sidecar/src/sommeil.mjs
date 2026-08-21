// PERSISTANCE DE L'ETAT SOMMEIL (C3, trou 2c).
//
// POURQUOI. Un agent ENDORMI (suspendu idle) doit se reveiller sur un message
// entrant MEME apres un redemarrage de Berlioz. Or l'ensemble `suspendus` du
// superviseur vit EN MEMOIRE : au redemarrage il repart vide, et un agent qui
// etait endormi ressemble alors a un agent ARRETE - `deliverToAgent` ne le
// reveille pas (il n'est pas dans `suspendus`), le message reste en inbox sans
// que personne ne relance l'agent. Le reveil natif ne survivait donc pas a un
// restart. On persiste l'ensemble des endormis pour le reconstruire au boot.
//
// DISTINGUER endormi (doit se reveiller sur message) de arrete (reste arrete)
// est tout l'interet : c'est la seule information que le disque doit porter en
// plus. Un fichier au niveau du workspace, PAS dans agent.json - agent.json
// porte la CONFIG d'un agent (nom, couleur, modele, droits), pas son etat
// runtime. Deux natures, deux fichiers (meme principe que agents-externes.json
// voisin d'appareils.json).

import fs from "node:fs";
import path from "node:path";
import { sabotaged } from "./sabotage.mjs";

const fichier = (workspaceDir) => path.join(workspaceDir, "services", "sommeil.json");

const EN_TETE =
  "agents ENDORMIS (suspendus idle) a reconstruire au demarrage : eux seuls se " +
  "reveillent sur un message entrant. Un agent ARRETE volontairement n'est pas ici. " +
  "Etat runtime, pas de la config (celle-ci vit dans agent.json).";

/** L'ensemble des slugs endormis, relu du disque. Vide si le fichier manque. */
export function lireEndormis(workspaceDir) {
  try {
    const d = JSON.parse(fs.readFileSync(fichier(workspaceDir), "utf8"));
    return new Set(Array.isArray(d.endormis) ? d.endormis : []);
  } catch {
    return new Set();
  }
}

function ecrire(workspaceDir, set) {
  const f = fichier(workspaceDir);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify({ quoi: EN_TETE, endormis: [...set] }, null, 2) + "\n");
}

/**
 * Marque un agent endormi sur disque.
 *
 * FALSIFICATION : sous "sommeil-non-persiste" on N'ECRIT PAS. En session l'agent
 * se reveille quand meme (le `suspendus` memoire le porte) ; le defaut n'apparait
 * qu'APRES un restart, ou le disque est la seule source. Un vecteur qui exige
 * "un endormi se reveille sur message APRES restart" doit alors rougir.
 */
export function marquerEndormi(workspaceDir, slug) {
  if (sabotaged("sommeil-non-persiste")) return;
  const set = lireEndormis(workspaceDir);
  set.add(slug);
  ecrire(workspaceDir, set);
}

/** Retire un agent de l'ensemble endormi (il redevient vivant/arrete). */
export function marquerReveille(workspaceDir, slug) {
  const set = lireEndormis(workspaceDir);
  if (set.delete(slug)) ecrire(workspaceDir, set);
}
