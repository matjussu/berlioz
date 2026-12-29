// Le planning : les missions ouvertes, leurs tâches rangées par état. Fonctions pures.

import { missionsOuvertes, type Missions } from "./mission.ts";
import { lignesAccueil } from "./agents.ts";
import type { FicheAgent } from "./types.ts";

export type LignePlanning = {
  agent: FicheAgent;
  illisible: boolean;
  /** L'heure de la dernière lecture, si la suivante a échoué. */
  perimee: string | null;
  aFaire: string[];
  enCours: string[];
  attend: string[];
  faites: number;
};

/** Une ligne par mission ouverte, dans l'ordre d'attention de l'accueil. Un agent qui
 *  pose une question sans avoir marqué de tâche garde quand même sa case « T'attend ». */
export function lignesPlanning(agents: FicheAgent[], missions: Missions): LignePlanning[] {
  const ordre = lignesAccueil(agents, true).map((l) => l.agent);
  return missionsOuvertes(ordre, missions).map(({ agent, mission }) => {
    const de = (etat: string) => (mission?.sections.taches ?? []).filter((t) => t.etat === etat).map((t) => t.texte);
    const attend = de("t-attend");
    if (!attend.length && agent.etat === "t-attend" && agent.question) attend.push(agent.question);
    return { agent, illisible: !mission, perimee: mission?.perimee ? mission.lu : null, aFaire: de("a-faire"), enCours: de("en-cours"), attend, faites: de("fait").length };
  });
}

/** Vrai tant qu'une fiche de mission n'a pas été lue : le planning n'est pas encore vide. */
export const enLecture = (agents: FicheAgent[], missions: Missions): boolean =>
  agents.some((a) => a.type === "travail" && !!a.mission && missions[a.nom] === undefined);
