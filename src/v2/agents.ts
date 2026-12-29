// Ce que l'accueil et la fiche lisent d'une liste d'agents. Fonctions pures.

import type { EtatAgent, FicheAgent, Geste, Jauge, TypeAgent } from "./types.ts";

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

export type LigneAccueil = { agent: FicheAgent; equipiers: FicheAgent[] };

const parAttention = (rang: (a: FicheAgent) => number) => (a: FicheAgent, b: FicheAgent) =>
  Number(b.type === "principal") - Number(a.type === "principal") ||
  rang(a) - rang(b) ||
  Date.parse(a.depuis) - Date.parse(b.depuis) ||
  a.nom.localeCompare(b.nom);

/** Les lignes de l'accueil : le principal en tête quel que soit son état, puis les
 *  agents allumés et les missions interrompues, par attention. À état égal, celui
 *  qui y est depuis le plus longtemps passe devant.
 *
 *  Un équipier se range sous son agent. S'il attend l'utilisateur, il fait monter
 *  la ligne de son agent ; s'il attend un ordre, c'est l'affaire de son agent. Un
 *  équipier dont l'agent n'est plus à l'écran garde sa propre ligne.
 *
 *  `eteintsAussi` : le même ordre pour ce qui suit les missions, pas les programmes. */
export function lignesAccueil(agents: FicheAgent[], eteintsAussi = false): LigneAccueil[] {
  const visibles = agents.filter(
    (a) => eteintsAussi || a.type === "principal" || estAllume(a) || a.etat === "interrompu",
  );
  const tetes = new Set(visibles.filter((a) => a.type !== "equipier").map((a) => a.nom));
  const sous = (nom: string) => visibles.filter((a) => a.type === "equipier" && a.parent === nom);
  const rang = (a: FicheAgent) =>
    Math.min(RANG[a.etat], ...sous(a.nom).filter((e) => RANG[e.etat] <= RANG["t-attend"]).map((e) => RANG[e.etat]));
  return visibles
    .filter((a) => tetes.has(a.nom) || !a.parent || !tetes.has(a.parent))
    .sort(parAttention(rang))
    .map((agent) => ({
      agent,
      equipiers: tetes.has(agent.nom) ? sous(agent.nom).sort(parAttention((a) => RANG[a.etat])) : [],
    }));
}

/** « boutique-5.maquettiste-1 » se lit « maquettiste-1 » sous boutique-5. */
export const nomCourt = (a: Pick<FicheAgent, "nom" | "parent">): string =>
  a.parent && a.nom.startsWith(`${a.parent}.`) ? a.nom.slice(a.parent.length + 1) : a.nom;

const FENETRE_MS = 10 * 60_000;

/** Ajoute un geste au sismographe d'un agent, et oublie ceux qui en sont sortis. */
export function poserGeste(agents: FicheAgent[], nom: string, geste: Geste): FicheAgent[] {
  const debut = Date.parse(geste.heure) - FENETRE_MS;
  return agents.map((a) =>
    a.nom === nom
      ? { ...a, activite: [...(a.activite ?? []).filter((g) => Date.parse(g.heure) >= debut), geste] }
      : a,
  );
}

export const dernierGeste = (agents: FicheAgent[]): number =>
  Math.max(0, ...agents.flatMap((a) => (a.activite ?? []).map((g) => Date.parse(g.heure) || 0)));

/** Pose une fiche reçue. La jauge et l'activité vivent dans leurs propres
 *  événements : une fiche qui arrive sans elles n'efface pas les dernières connues. */
export function poserFiche(agents: FicheAgent[], fiche: FicheAgent): FicheAgent[] {
  const i = agents.findIndex((a) => a.nom === fiche.nom);
  if (i < 0) return [...agents, { ...fiche, activite: fiche.activite ?? [] }];
  const suite = agents.slice();
  suite[i] = { ...fiche, jauge: fiche.jauge ?? agents[i].jauge ?? null, activite: fiche.activite ?? agents[i].activite };
  return suite;
}

export function poserJauge(agents: FicheAgent[], nom: string, jauge: Jauge): FicheAgent[] {
  return agents.map((a) => (a.nom === nom ? { ...a, jauge } : a));
}

export const equipiersDe = (agents: FicheAgent[], nom: string): FicheAgent[] =>
  agents.filter((a) => a.parent === nom && a.etat !== "eteint");

export const libelleEffort = (j: Jauge | null | undefined): string | null => (j?.effort ? (EFFORTS[j.effort] ?? j.effort) : null);

export function libelleModele(j: Jauge | null | undefined): string | null {
  if (!j?.modele) return null;
  const effort = libelleEffort(j);
  return effort ? `${j.modele} · ${effort}` : j.modele;
}
