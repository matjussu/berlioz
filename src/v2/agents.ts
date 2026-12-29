// Ce que l'accueil et la fiche lisent d'une liste d'agents. Fonctions pures.

import type { EtatAgent, FicheAgent, Geste, Jauge, Mission, TypeAgent } from "./types.ts";

/** Les trois groupes de l'accueil : ce qui attend un geste de l'utilisateur, ce qui
 *  travaille, ce qui est prêt. */
const GROUPE: Record<EtatAgent, number> = {
  interrompu: 0,
  "t-attend": 0,
  demarre: 1,
  travaille: 1,
  libre: 2,
  eteint: 2,
};

export const LIBELLE_ETAT: Record<EtatAgent, string> = {
  demarre: "Starting",
  travaille: "Working",
  "t-attend": "Waiting for you",
  libre: "Ready",
  eteint: "Off",
  interrompu: "Interrupted",
};

export const LIBELLE_TYPE: Record<TypeAgent, string> = {
  principal: "Main agent",
  travail: "Agent",
  equipier: "Teammate",
};

const EFFORTS: Record<string, string> = {
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "very high",
  max: "maximum",
};

export const estAllume = (a: FicheAgent): boolean =>
  a.etat !== "eteint" && a.etat !== "interrompu";

export type LigneAccueil = { agent: FicheAgent; equipiers: FicheAgent[]; groupe: number };

/** Les lignes de l'accueil : le principal quel que soit son état, les agents allumés et
 *  les missions interrompues, par groupe. Dans un groupe, le principal d'abord, puis
 *  celui qui y est depuis le plus longtemps : un nouveau venu se pose à la fin, et
 *  personne ne change de place tant qu'il ne change pas de groupe.
 *
 *  Un équipier se range sous son agent, à une place fixe. S'il attend l'utilisateur, il
 *  fait monter la ligne de son agent ; s'il attend un ordre, c'est l'affaire de son
 *  agent. Un équipier dont l'agent n'est plus à l'écran garde sa propre ligne.
 *
 *  `eteintsAussi` : le même ordre pour ce qui suit les missions, pas les programmes. */
export function lignesAccueil(agents: FicheAgent[], eteintsAussi = false): LigneAccueil[] {
  const visibles = agents.filter(
    (a) => eteintsAussi || a.type === "principal" || estAllume(a) || a.etat === "interrompu",
  );
  const tetes = new Set(visibles.filter((a) => a.type !== "equipier").map((a) => a.nom));
  return visibles
    .filter((a) => tetes.has(a.nom) || !a.parent || !tetes.has(a.parent))
    .map((agent) => {
      const equipiers = tetes.has(agent.nom)
        ? visibles.filter((a) => a.type === "equipier" && a.parent === agent.nom).sort((a, b) => a.nom.localeCompare(b.nom, "en", { numeric: true }))
        : [];
      return { agent, equipiers, groupe: equipiers.some((e) => GROUPE[e.etat] === 0) ? 0 : GROUPE[agent.etat] };
    })
    .sort(
      (a, b) =>
        a.groupe - b.groupe ||
        Number(b.agent.type === "principal") - Number(a.agent.type === "principal") ||
        Date.parse(a.agent.depuis) - Date.parse(b.agent.depuis) ||
        a.agent.nom.localeCompare(b.agent.nom),
    );
}

/** Les mêmes lignes, chacune à la place et dans le groupe qu'elle avait : la souris est
 *  dessus. Une ligne neuve attend à la fin. */
export function tenirOrdre(avant: LigneAccueil[], lignes: LigneAccueil[]): LigneAccueil[] {
  const tenues = avant.flatMap(({ agent, groupe }) => {
    const l = lignes.find((x) => x.agent.nom === agent.nom);
    return l ? [{ ...l, groupe }] : [];
  });
  return [...tenues, ...lignes.filter((l) => !avant.some((x) => x.agent.nom === l.agent.nom))];
}

/** Sous le nom : ce que fait l'agent. Sa mission finie, ce qu'il a fait en dernier. null : rien à en dire. */
export function phraseAgent(agent: FicheAgent, mission: Mission | null | undefined): string | null {
  if (agent.type === "equipier") return agent.parent && `Teammate of ${agent.parent}`;
  const titre = mission?.faits?.titre;
  if (!titre) return null;
  return mission.faits?.etat === "close" ? `Last job: ${titre}` : titre;
}

/** « shop-5.designer-1 » se lit « designer-1 » sous shop-5. */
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
