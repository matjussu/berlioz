// Ce que la fenêtre lit d'une fiche de mission (contrat, section 3). Fonctions pures.

import { nomParmi } from "./agents.ts";
import { heureDe, jourDe, jourMois } from "./dates.ts";
import type { EtatTache, Faits, FicheAgent, LigneCourrier, Mission, Tache } from "./types.ts";

export const LIBELLE_TACHE: Record<EtatTache, string> = {
  fait: "Done",
  "en-cours": "In progress",
  "t-attend": "Waiting for you",
  "a-faire": "To do",
};

/** Sa fin est demandée : ici, ou déjà d'après sa fiche de mission. */
export const seTermine = (nom: string, { missions, clotures }: { missions: Missions; clotures: string[] }): boolean =>
  clotures.includes(nom) || missions[nom]?.faits?.etat === "en-cloture";

/** Les titres que l'agent écrit dans sa fiche (contrat), et comment la fenêtre les dit. */
const TITRES: Record<string, string> = {
  "Ce que tu voulais": "What you wanted",
  "Ce qui est fait": "What is done",
  "Ce qui reste": "What is left",
  "Les difficultés": "Difficulties",
  "Les règles à revoir": "Rules to review",
};
export const TITRES_COMPTE_RENDU = Object.keys(TITRES);
/** « Où en est-on » : du projet, réclamé avec le compte rendu. */
export const libelleTitre = (titre: string): string => TITRES[titre] ?? (titre === "Où en est-on" ? "Where things stand" : titre);

/** `perimee` : la relecture suivante a échoué, ceci est ce qu'on avait lu à l'heure `lu`. */
export type MissionLue = Mission & { lu: string; perimee?: boolean };

/** Les fiches lues, par nom d'agent. null : elle ne se lit pas. Absente : pas encore lue. */
export type Missions = Record<string, MissionLue | null>;

const parEtat = (m: Mission, etat: EtatTache): Tache[] => m.sections.taches.filter((t) => t.etat === etat);

/** La bande de la fiche : ce que l'agent fait, puis la prochaine chose à faire.
 *  Sans tâche en cours, celle qui attend l'utilisateur en tient lieu, sous le titre que
 *  lui donne le planning. Une mission close n'a plus rien en cours, quoi que l'agent ait
 *  laissé dans ses cases. */
export function bande(m: Mission): { titre: string; actuelle: string | null; autres: number; ensuite: string | null } {
  const de = (etat: EtatTache) => (m.faits?.etat === "close" ? [] : parEtat(m, etat));
  const etat = !de("en-cours").length && de("t-attend").length ? "t-attend" : "en-cours";
  return {
    titre: LIBELLE_TACHE[etat],
    actuelle: de(etat)[0]?.texte ?? null,
    autres: Math.max(0, de(etat).length - 1),
    ensuite: de("a-faire")[0]?.texte ?? null,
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

/** « 20:02 » aujourd'hui, « 28 Dec 20:02 » un autre jour. */
export function moment(iso: string, maintenant: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const heure = heureDe(d);
  return d.toDateString() === new Date(maintenant).toDateString() ? heure : `${jourDe(d)} ${heure}`;
}

/** « at 14:50 », « on 28 Dec 20:02 ». */
const quand = (m: string): string => (m.includes(" ") ? `on ${m}` : `at ${m}`);

/** « read at 14:50 », « read on 28 Dec 20:02 ». */
export const luA = (iso: string, maintenant: number): string => `read ${quand(moment(iso, maintenant))}`;

const COUPURE = {
  service: "Service stopped",
  "limite-usage": "Usage limit reached",
  fournisseur: "Stopped by a Claude error",
};

/** Une coupure et sa cause, sans inventer l'heure que Berlioz n'a pas. Le jour de la reprise ne se redit que s'il change. */
export function direCoupure({ heure, reprise, cause }: Faits["coupures"][number], maintenant: number): string {
  const arret = moment(heure ?? "", maintenant);
  const retour = moment(reprise ?? "", arret ? Date.parse(heure!) : maintenant);
  return `${COUPURE[cause ?? "service"] ?? "Stopped"} ${arret ? quand(arret) : "at an unknown time"}${retour ? `, resumed ${quand(retour)}` : ""}.`;
}

/** Une donnée gardée quand sa relecture échoue ne passe jamais pour fraîche. */
export const neSeRelitPlus = (lu: string, maintenant: number, pourquoi?: string): string =>
  `No longer updating, ${luA(lu, maintenant)}${pourquoi ? `. ${pourquoi}` : ""}`;

/** Une ligne de journal, « 29/12 20h00 : texte ». L'agent l'écrit à la main : si le
 *  moment ne se reconnaît pas, la ligne entière reste le texte. */
export function ligneJournal(ligne: string, maintenant: number): { quand: string; texte: string } {
  const lu = /^\**(?:(\d{1,2}\/\d{1,2})(?:\/\d{2,4})?[ ,]+)?(\d{1,2}[h:]\d{2})\**\s*[:-]?\s*\**\s*(.+)$/.exec(ligne);
  if (!lu) return { quand: "", texte: ligne };
  const [, jour, heure, texte] = lu;
  const h = heure.replace("h", ":").padStart(5, "0");
  const [j, m] = (jour ?? "").split("/").map(Number);
  const dit = jour && jourMois(j, m);
  return { quand: dit && dit !== jourDe(new Date(maintenant)) ? `${dit} ${h}` : h, texte };
}

/** Qui parle, tel que la fenêtre le nomme. */
export const nomCourrier = (nom: string, agents: FicheAgent[]): string =>
  nom === "berlioz" ? "Berlioz" : nom === "utilisateur" ? "You" : nomParmi(agents, nom);

export const entre = (l: LigneCourrier, a: string, b: string): boolean =>
  (l.de === a && l.vers === b) || (l.de === b && l.vers === a);
