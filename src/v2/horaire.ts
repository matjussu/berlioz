// Ce que la fenêtre dit d'une automatisation (contrat, section 10). Fonctions pures.

import { heureDe, jourNomme } from "./dates.ts";
import type { Cible, Horaire, Passage } from "./types.ts";

export const JOURS = [
  { id: "lun", nom: "Monday" },
  { id: "mar", nom: "Tuesday" },
  { id: "mer", nom: "Wednesday" },
  { id: "jeu", nom: "Thursday" },
  { id: "ven", nom: "Friday" },
  { id: "sam", nom: "Saturday" },
  { id: "dim", nom: "Sunday" },
];
export const MINUTES_MIN = 15;

export function quand(h: Horaire): string {
  if (h.type === "interval") {
    if (h.minutes % 60) return `Every ${h.minutes} minutes`;
    return h.minutes === 60 ? "Every hour" : `Every ${h.minutes / 60} hours`;
  }
  const a = `at ${h.heure}`;
  if (h.type === "daily" || h.jours.length === 7) return `Every day ${a}`;
  const choisis = JOURS.filter((j) => h.jours.includes(j.id));
  if (choisis.map((j) => j.id).join() === "lun,mar,mer,jeu,ven") return `Monday to Friday ${a}`;
  const noms = choisis.map((j) => j.nom);
  const dits = noms.length > 1 ? `${noms.slice(0, -1).join(", ")} and ${noms[noms.length - 1]}` : noms[0];
  return `Every ${dits} ${a}`;
}

/** `dire` rend le nom à montrer pour un identifiant d'agent. */
type Dire = (nom: string) => string;
const telQuel: Dire = (nom) => nom;

export const aQui = (c: Cible, dire = telQuel): string =>
  "agent" in c ? dire(c.agent) : c.nouvel_agent.projet ? `a new agent on ${c.nouvel_agent.projet}` : "a new agent, without a project";

/** Les champs du formulaire : tous présents, pour changer d'avis sans rien perdre. */
export type Champs = { type: Horaire["type"] | null; minutes: string; heure: string; jours: string[]; agent: string | null; projet: string; texte: string };

/** `agent` vide : un agent neuf ; null : à choisir, comme `type`. Ce que Berlioz n'a pas compris reste à remplir. */
export function enChamps(horaire: Horaire | null, cible: Cible | null, texte: string): Champs {
  return {
    type: horaire?.type ?? null,
    minutes: horaire?.type === "interval" ? String(horaire.minutes) : "30",
    heure: horaire && horaire.type !== "interval" ? horaire.heure : "",
    jours: horaire?.type === "weekly" ? horaire.jours : ["lun", "mar", "mer", "jeu", "ven"],
    agent: !cible ? null : "agent" in cible ? cible.agent : "",
    projet: cible && "nouvel_agent" in cible ? (cible.nouvel_agent.projet ?? "") : "",
    texte,
  };
}

/** Les champs relus, ou la première chose qui manque. */
export function lireChamps(c: Champs): { horaire: Horaire; cible: Cible; texte: string } | { manque: string } {
  const minutes = Number(c.minutes);
  if (c.type === null) return { manque: "Choose when to send it." };
  if (c.type === "interval" && (!Number.isInteger(minutes) || minutes < MINUTES_MIN)) return { manque: `Leave at least ${MINUTES_MIN} minutes between two runs.` };
  if (c.type !== "interval" && !c.heure) return { manque: "Choose a time." };
  if (c.type === "weekly" && c.jours.length === 0) return { manque: "Choose at least one day." };
  if (c.agent === null) return { manque: "Choose who gets it." };
  if (!c.texte.trim()) return { manque: "Write the text to send." };
  return {
    horaire:
      c.type === "interval" ? { type: "interval", minutes }
      : c.type === "daily" ? { type: "daily", heure: c.heure }
      : { type: "weekly", jours: JOURS.map((j) => j.id).filter((j) => c.jours.includes(j)), heure: c.heure },
    cible: c.agent ? { agent: c.agent } : { nouvel_agent: { projet: c.projet || null } },
    texte: c.texte.trim(),
  };
}

/** Une fois corrigée, l'automatisation ne dit plus ce que disait la phrase : on la réécrit. */
export const phraseDe = (a: { horaire: Horaire; cible: Cible; texte: string }, dire = telQuel) => `${quand(a.horaire)}, to ${aQui(a.cible, dire)}: ${a.texte}`;

/** « today at 08:30 », « tomorrow at 08:30 », « Wed 31 Dec at 08:30 ». */
export function rendezVous(iso: string, maintenant: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const minuit = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ecart = Math.round((minuit(d) - minuit(new Date(maintenant))) / 86_400_000);
  const a = `at ${heureDe(d)}`;
  if (ecart === 0) return `today ${a}`;
  if (ecart === 1) return `tomorrow ${a}`;
  if (ecart === -1) return `yesterday ${a}`;
  return `${jourNomme(d)} ${a}`;
}

/** Le dernier passage en mots. Un texte remis n'est pas un travail fait : on ne dit pas « réussi ». */
export function dernierPassage(p: Passage | undefined, maintenant: number, dire = telQuel): string {
  if (!p) return "not run yet";
  if (p.reussi === null) return "running";
  const fait = p.reussi ? `text delivered${p.agent ? ` to ${dire(p.agent)}` : ""}` : "failed";
  return `${fait}, ${rendezVous(p.heure, maintenant)}${p.prevu ? "" : ", started by hand"}`;
}
