// Ce que l'accueil et la fiche lisent d'une liste d'agents. Fonctions pures.

import type { EtatAgent, FicheAgent, Jauge, TypeAgent } from "./types.ts";

/** L'ordre d'attention : ce qui demande un geste d'abord, ce qui avance seul ensuite. */
const RANG: Record<EtatAgent, number> = {
  interrompu: 0,
  "t-attend": 1,
  libre: 2,
  demarre: 3,
  travaille: 4,
  eteint: 5,
};

export const LIBELLE_ETAT: Record<EtatAgent, string> = {
  demarre: "Démarre",
  travaille: "Travaille",
  "t-attend": "T'attend",
  libre: "Attend un ordre",
  eteint: "Éteint",
  interrompu: "Mission interrompue",
};

export const LIBELLE_TYPE: Record<TypeAgent, string> = {
  principal: "Agent principal",
  travail: "Agent de travail",
  equipier: "Équipier",
};

const EFFORTS: Record<string, string> = {
  low: "bas",
  medium: "moyen",
  high: "haut",
  xhigh: "très haut",
  max: "maximal",
};

export const estAllume = (a: FicheAgent): boolean =>
  a.etat !== "eteint" && a.etat !== "interrompu";

/** Les lignes de l'accueil : le principal en tête quel que soit son état, puis
 *  les agents allumés et les missions interrompues, par attention. À état égal,
 *  celui qui y est depuis le plus longtemps passe devant. */
export function lignesAccueil(agents: FicheAgent[]): FicheAgent[] {
  return agents
    .filter((a) => a.type === "principal" || estAllume(a) || a.etat === "interrompu")
    .sort(
      (a, b) =>
        Number(b.type === "principal") - Number(a.type === "principal") ||
        RANG[a.etat] - RANG[b.etat] ||
        Date.parse(a.depuis) - Date.parse(b.depuis) ||
        a.nom.localeCompare(b.nom),
    );
}

/** Pose une fiche reçue. La jauge vit dans son propre événement : une fiche qui
 *  arrive sans elle n'efface pas la dernière connue. */
export function poserFiche(agents: FicheAgent[], fiche: FicheAgent): FicheAgent[] {
  const i = agents.findIndex((a) => a.nom === fiche.nom);
  if (i < 0) return [...agents, fiche];
  const suite = agents.slice();
  suite[i] = { ...fiche, jauge: fiche.jauge ?? agents[i].jauge ?? null };
  return suite;
}

export function poserJauge(agents: FicheAgent[], nom: string, jauge: Jauge): FicheAgent[] {
  return agents.map((a) => (a.nom === nom ? { ...a, jauge } : a));
}

export const equipiersDe = (agents: FicheAgent[], nom: string): FicheAgent[] =>
  agents.filter((a) => a.parent === nom && a.etat !== "eteint");

export function libelleModele(j: Jauge | null | undefined): string | null {
  if (!j?.modele) return null;
  return j.effort ? `${j.modele} · ${EFFORTS[j.effort] ?? j.effort}` : j.modele;
}
