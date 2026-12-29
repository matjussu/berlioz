// Ce que la fenêtre lit d'un projet (contrat, section 12). Fonctions pures.

import { heureDe, jourDe, jourMois } from "./dates.ts";
import type { FicheAgent, MissionProjet } from "./types.ts";

/** « 20:02 » aujourd'hui, « 28 Dec » un autre jour. */
export function jour(iso: string, maintenant: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toDateString() === new Date(maintenant).toDateString() ? heureDe(d) : jourDe(d);
}

/** « 2026-12-28 », écrit par un agent, se lit « 28 Dec ». */
export function jourEcrit(date: string | null): string {
  const [, mois, jour] = (date ?? "").split("-").map(Number);
  return jour ? jourMois(jour, mois) : "";
}

/** Combien de temps une mission a duré : « 12 min », « 3 h », « 5 days », « 3 weeks ». */
export function dureeMission(ouverte: string, close: string): string {
  const min = Math.floor((Date.parse(close) - Date.parse(ouverte)) / 60_000);
  if (Number.isNaN(min) || min < 0) return "";
  if (min < 1) return "less than a minute";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h`;
  const j = Math.floor(h / 24);
  if (j < 14) return j > 1 ? `${j} days` : "1 day";
  return `${Math.floor(j / 7)} weeks`;
}

/** Les ouvertes dans l'ordre du service, les passées de la dernière close à la première. */
export function ranger(missions: MissionProjet[]): { ouvertes: MissionProjet[]; passees: MissionProjet[] } {
  return {
    ouvertes: missions.filter((m) => m.etat !== "close"),
    passees: missions
      .filter((m) => m.etat === "close")
      .sort((a, b) => Date.parse(b.close ?? b.ouverte) - Date.parse(a.close ?? a.ouverte)),
  };
}

/** L'agent d'une mission, reconnu à son dossier : un nom peut avoir resservi. */
export const agentDe = (agents: FicheAgent[], m: MissionProjet): FicheAgent | undefined =>
  agents.find((a) => a.type === "travail" && !!a.mission && m.fiche === `${a.mission}/mission.md`);
