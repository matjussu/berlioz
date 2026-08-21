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
  "`signatures` porte, PAR agent endormi, la signature de son annuaire au moment " +
  "de l'endormissement (C2b) : comparee au reveil, elle dit si le graphe a change " +
  "pendant le sommeil et donc s'il faut lui reinjecter l'annuaire frais. " +
  "Etat runtime, pas de la config (celle-ci vit dans agent.json).";

/** Lecture brute du fichier (forme complete). Vide si absent/illisible. */
function lire(workspaceDir) {
  try {
    const d = JSON.parse(fs.readFileSync(fichier(workspaceDir), "utf8"));
    return {
      endormis: Array.isArray(d.endormis) ? d.endormis : [],
      // Retro-compatible : un fichier ecrit avant C2b n'a pas de `signatures`.
      // Un agent sans signature stampee ne declenche pas de reinjection au reveil
      // (sigAvant null => on ne reinjecte pas), ce qui est le comportement sur.
      signatures: d.signatures && typeof d.signatures === "object" ? d.signatures : {},
    };
  } catch {
    return { endormis: [], signatures: {} };
  }
}

/** L'ensemble des slugs endormis, relu du disque. Vide si le fichier manque. */
export function lireEndormis(workspaceDir) {
  return new Set(lire(workspaceDir).endormis);
}

/**
 * La signature d'annuaire stampee a l'endormissement de `slug`, ou null si
 * aucune (agent non endormi, ou fichier d'avant C2b). null vaut "pas de point de
 * comparaison" : au reveil, on ne reinjecte pas sur un null (on n'invente pas un
 * changement qu'on ne sait pas mesurer).
 */
export function lireSignatureSommeil(workspaceDir, slug) {
  const s = lire(workspaceDir).signatures[slug];
  return typeof s === "string" ? s : null;
}

function ecrire(workspaceDir, endormis, signatures) {
  const f = fichier(workspaceDir);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(
    f,
    JSON.stringify({ quoi: EN_TETE, endormis: [...endormis], signatures }, null, 2) + "\n"
  );
}

/**
 * Marque un agent endormi sur disque, avec la SIGNATURE de son annuaire a cet
 * instant (C2b) - c'est le point de comparaison qui dira, au reveil, si le graphe
 * a change pendant le sommeil.
 *
 * FALSIFICATION : sous "sommeil-non-persiste" on N'ECRIT PAS. En session l'agent
 * se reveille quand meme (le `suspendus` memoire le porte) ; le defaut n'apparait
 * qu'APRES un restart, ou le disque est la seule source. Un vecteur qui exige
 * "un endormi se reveille sur message APRES restart" doit alors rougir.
 */
export function marquerEndormi(workspaceDir, slug, signature = null) {
  if (sabotaged("sommeil-non-persiste")) return;
  const { endormis, signatures } = lire(workspaceDir);
  const set = new Set(endormis);
  set.add(slug);
  if (signature != null) signatures[slug] = signature;
  ecrire(workspaceDir, set, signatures);
}

/** Retire un agent de l'ensemble endormi (il redevient vivant/arrete). Efface
 *  aussi sa signature : elle n'a de sens que le temps du sommeil. */
export function marquerReveille(workspaceDir, slug) {
  const { endormis, signatures } = lire(workspaceDir);
  const set = new Set(endormis);
  const avait = set.delete(slug);
  const avaitSig = slug in signatures;
  if (avait || avaitSig) {
    delete signatures[slug];
    ecrire(workspaceDir, set, signatures);
  }
}
