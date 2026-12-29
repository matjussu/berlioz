// Ce que la fenêtre dit d'une automatisation (contrat, section 10). Fonctions pures.

import type { Cible, Horaire, Passage } from "./types.ts";

export const JOURS = [
  { id: "lun", nom: "lundi" },
  { id: "mar", nom: "mardi" },
  { id: "mer", nom: "mercredi" },
  { id: "jeu", nom: "jeudi" },
  { id: "ven", nom: "vendredi" },
  { id: "sam", nom: "samedi" },
  { id: "dim", nom: "dimanche" },
];
export const MINUTES_MIN = 15;

/** « 08:30 » se lit « 8h30 », « 09:00 » se lit « 9h ». */
const heureDite = (h: string) => {
  const [hh, mm] = h.split(":");
  return `${Number(hh)}h${mm === "00" ? "" : mm}`;
};

export function quand(h: Horaire): string {
  if (h.type === "interval") {
    if (h.minutes % 60) return `Toutes les ${h.minutes} minutes`;
    return h.minutes === 60 ? "Toutes les heures" : `Toutes les ${h.minutes / 60} heures`;
  }
  const a = `à ${heureDite(h.heure)}`;
  if (h.type === "daily" || h.jours.length === 7) return `Tous les jours ${a}`;
  const choisis = JOURS.filter((j) => h.jours.includes(j.id));
  if (choisis.map((j) => j.id).join() === "lun,mar,mer,jeu,ven") return `Du lundi au vendredi ${a}`;
  const noms = choisis.map((j) => j.nom);
  const dits = noms.length > 1 ? `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}` : noms[0];
  return `Chaque ${dits} ${a}`;
}

export const aQui = (c: Cible): string =>
  "agent" in c ? c.agent : c.nouvel_agent.projet ? `un agent neuf sur ${c.nouvel_agent.projet}` : "un agent neuf, sans projet";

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
  if (c.type === null) return { manque: "Choisis quand l'envoyer." };
  if (c.type === "interval" && (!Number.isInteger(minutes) || minutes < MINUTES_MIN)) return { manque: `Au moins ${MINUTES_MIN} minutes entre deux passages.` };
  if (c.type !== "interval" && !c.heure) return { manque: "Il manque l'heure." };
  if (c.type === "weekly" && c.jours.length === 0) return { manque: "Choisis au moins un jour." };
  if (c.agent === null) return { manque: "Choisis à qui l'envoyer." };
  if (!c.texte.trim()) return { manque: "Il manque le texte à envoyer." };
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
export const phraseDe = (a: { horaire: Horaire; cible: Cible; texte: string }) => `${quand(a.horaire)}, à ${aQui(a.cible)} : ${a.texte}`;

/** « aujourd'hui à 8h30 », « demain à 8h30 », « mercredi 31/12 à 8h30 ». */
export function rendezVous(iso: string, maintenant: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const minuit = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ecart = Math.round((minuit(d) - minuit(new Date(maintenant))) / 86_400_000);
  const deux = (n: number) => String(n).padStart(2, "0");
  const a = `à ${heureDite(`${d.getHours()}:${deux(d.getMinutes())}`)}`;
  if (ecart === 0) return `aujourd'hui ${a}`;
  if (ecart === 1) return `demain ${a}`;
  if (ecart === -1) return `hier ${a}`;
  return `${JOURS[(d.getDay() + 6) % 7].nom} ${deux(d.getDate())}/${deux(d.getMonth() + 1)} ${a}`;
}

/** Le dernier passage en mots. Un texte remis n'est pas un travail fait : on ne dit pas « réussi ». */
export function dernierPassage(p: Passage | undefined, maintenant: number): string {
  if (!p) return "pas encore passé";
  if (p.reussi === null) return "en cours";
  const fait = p.reussi ? `texte remis${p.agent ? ` à ${p.agent}` : ""}` : "abandonné";
  return `${fait}, ${rendezVous(p.heure, maintenant)}${p.prevu ? "" : ", lancé à la main"}`;
}

/** Un guillemet ne passe pas seul à la ligne. */
export const soude = (texte: string): string => texte.replace(/« /g, "«\u00a0").replace(/ »/g, "\u00a0»");
