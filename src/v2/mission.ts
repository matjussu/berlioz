// Ce que la fenêtre lit d'une fiche de mission (contrat, section 3). Fonctions pures.

import type { EtatTache, FicheAgent, LigneCourrier, Mission, Tache } from "./types.ts";

export const LIBELLE_TACHE: Record<EtatTache, string> = {
  fait: "Faite",
  "en-cours": "En cours",
  "t-attend": "T'attend",
  "a-faire": "À faire",
};

export const TITRES_COMPTE_RENDU = [
  "Ce que tu voulais",
  "Ce qui est fait",
  "Ce qui reste",
  "Les difficultés",
  "Les règles à revoir",
];

/** `perimee` : la relecture suivante a échoué, ceci est ce qu'on avait lu à l'heure `lu`. */
export type MissionLue = Mission & { lu: string; perimee?: boolean };

/** Les fiches lues, par nom d'agent. null : elle ne se lit pas. Absente : pas encore lue. */
export type Missions = Record<string, MissionLue | null>;

const parEtat = (m: Mission, etat: EtatTache): Tache[] => m.sections.taches.filter((t) => t.etat === etat);

/** La bande de la fiche : ce que l'agent fait, puis la prochaine chose à faire.
 *  Sans tâche en cours, celle qui attend l'utilisateur en tient lieu. Une mission
 *  close n'a plus rien en cours, quoi que l'agent ait laissé dans ses cases. */
export function bande(m: Mission): { enCours: string | null; autres: number; ensuite: string | null } {
  if (m.faits?.etat === "close") return { enCours: null, autres: 0, ensuite: null };
  const enCours = parEtat(m, "en-cours");
  const actives = enCours.length ? enCours : parEtat(m, "t-attend");
  return {
    enCours: actives[0]?.texte ?? null,
    autres: Math.max(0, actives.length - 1),
    ensuite: parEtat(m, "a-faire")[0]?.texte ?? null,
  };
}

export type MissionOuverte = { agent: FicheAgent; mission: MissionLue | null };

/** Les missions que personne n'a terminées, même si leur agent est éteint : dans
 *  l'ordre des agents, que l'appelant a trié. Une fiche illisible compte : rien ne
 *  dit que sa mission est finie. */
export const missionsOuvertes = (agents: FicheAgent[], missions: Missions): MissionOuverte[] =>
  agents.flatMap((agent) => {
    const mission = agent.type === "travail" ? missions[agent.nom] : undefined;
    return mission !== undefined && mission?.faits?.etat !== "close" ? [{ agent, mission }] : [];
  });

const deux = (n: number) => String(n).padStart(2, "0");
const jourMois = (d: Date) => `${deux(d.getDate())}/${deux(d.getMonth() + 1)}`;

/** « 20h02 » aujourd'hui, « 28/12 20h02 » un autre jour. */
export function moment(iso: string, maintenant: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const heure = `${deux(d.getHours())}h${deux(d.getMinutes())}`;
  return d.toDateString() === new Date(maintenant).toDateString() ? heure : `${jourMois(d)} ${heure}`;
}

/** « lu à 14h50 », « lu le 28/12 20h02 ». */
export function luA(iso: string, maintenant: number): string {
  const m = moment(iso, maintenant);
  return m.includes(" ") ? `lu le ${m}` : `lu à ${m}`;
}

/** Une donnée gardée quand sa relecture échoue ne passe jamais pour fraîche. */
export const neSeRelitPlus = (lu: string, maintenant: number, pourquoi?: string): string =>
  `Ne se relit plus, ${luA(lu, maintenant)}${pourquoi ? ` : ${pourquoi}` : ""}`;

/** Une ligne de journal, « 29/12 20h00 : texte ». L'agent l'écrit à la main : si le
 *  moment ne se reconnaît pas, la ligne entière reste le texte. */
export function ligneJournal(ligne: string, maintenant: number): { quand: string; texte: string } {
  const lu = /^\**(?:(\d{1,2}\/\d{1,2})(?:\/\d{2,4})?[ ,]+)?(\d{1,2}[h:]\d{2})\**\s*[:-]?\s*\**\s*(.+)$/.exec(ligne);
  if (!lu) return { quand: "", texte: ligne };
  const [, jour, heure, texte] = lu;
  const h = heure.replace(":", "h");
  return { quand: jour && jour !== jourMois(new Date(maintenant)) ? `${jour} ${h}` : h, texte };
}

/** Qui parle, tel que la fenêtre le nomme. */
export const nomCourrier = (nom: string): string =>
  nom === "berlioz" ? "Berlioz" : nom === "utilisateur" ? "Toi" : nom;

export const entre = (l: LigneCourrier, a: string, b: string): boolean =>
  (l.de === a && l.vers === b) || (l.de === b && l.vers === a);
