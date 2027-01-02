// Ce que la fenêtre dit quand quelque chose cloche : une phrase, ce qui s'est passé, et le geste qui
// le règle. Fonctions pures ; les boutons sont dans Bandeau.tsx.

import { estAllume, estPersistant, libelleEtat, nomDe, nomParmi, phraseInterruption } from "./agents.ts";
import type { Abime, FicheAgent, Harnais, SourceDuJour } from "./types";

/** Ce que le service a signalé, par identifiants : un agent renommé entre-temps se lit sous son nom neuf. */
export type Alerte =
  | { type: "boucle"; agent: string; avec: string; reponses: number }
  | { type: "partage"; agent: string; texte: string }
  | { type: "compte-rendu-incomplet"; agent: string; manque: string[] }
  | { type: "message-non-remis" | "bloque-au-depart" | "interrompu"; agent: string };

/** `vers` : l'agent dont la fiche s'ouvre. */
export type Geste = { libelle: string; vers: string; onglet?: "terminal" | "mission" | "courrier"; avec?: string };
export type Avis = { phrase: string; detail?: string; geste?: Geste };

/** L'autre agent du même dossier, choisi comme le fait le service : un permanent avec un agent de travail
 *  allumé. Lui suit les liens, pas la fenêtre : elle peut ne pas le trouver. */
const voisin = (agents: FicheAgent[], nom: string): FicheAgent | undefined => {
  const neuf = agents.find((a) => a.nom === nom);
  return neuf && agents.find((a) => a !== neuf && a.type !== "equipier" && a.dossier === neuf.dossier && estPersistant(a) !== estPersistant(neuf) && (estPersistant(a) || estAllume(a)));
};

export function direAlerte(a: Alerte, agents: FicheAgent[], maintenant: number): Avis | null {
  const nom = nomParmi(agents, a.agent);
  const ouvrir = (qui: string, plus?: Partial<Geste>): Geste => ({ libelle: `Open ${nomParmi(agents, qui)}`, vers: qui, ...plus });
  switch (a.type) {
    case "boucle":
      return {
        phrase: `${nom} and ${nomParmi(agents, a.avec)} keep answering each other: ${a.reponses} replies without you.`,
        geste: { libelle: "See their messages", vers: a.agent, onglet: "courrier", avec: a.avec },
      };
    case "partage": {
      const autre = voisin(agents, a.agent);
      return autre
        ? { phrase: `${nomDe(autre)} and ${nom} work in the same folder: its settings run twice.`, detail: a.texte, geste: ouvrir(autre.nom) }
        : { phrase: `${nom}: ${a.texte}` };
    }
    case "compte-rendu-incomplet":
      return { phrase: `${nom} didn't finish its report.`, detail: a.manque.length ? `Still missing: ${a.manque.join(", ")}.` : undefined, geste: ouvrir(a.agent, { onglet: "mission" }) };
    case "message-non-remis":
      return { phrase: `A message from Berlioz didn't reach ${nom}.`, geste: ouvrir(a.agent) };
    case "bloque-au-depart":
      return { phrase: `${nom} needs an answer to start.`, geste: { libelle: "Answer", vers: a.agent, onglet: "terminal" } };
    case "interrompu": {
      const agent = agents.find((x) => x.nom === a.agent);
      return agent?.etat === "interrompu" ? { phrase: phraseArret(agent, maintenant), geste: ouvrir(a.agent) } : null;
    }
  }
}

/** Loin de sa ligne, l'état de l'agent ne se voit pas : la phrase le dit. */
function phraseArret(a: FicheAgent, maintenant: number): string {
  const phrase = phraseInterruption(a.interruption, maintenant);
  if (!phrase) return `${nomDe(a)} stopped.`;
  return a.interruption?.cause === "limite-usage" ? `${nomDe(a)}: ${libelleEtat(a).toLowerCase()}. ${phrase}` : `${nomDe(a)}: ${phrase}`;
}

export function phraseAbime({ quoi, nom, message }: Abime, agents: FicheAgent[] = []): string {
  if (quoi === "agent") return `${nom} is missing: its file is damaged.`;
  if (quoi === "mission") return `The mission of ${nomParmi(agents, nom)} can't be followed: its file is damaged.`;
  if (quoi === "automatisation") return `The automation ${nom} won't run: its file is damaged.`;
  return message;
}

/** Le bandeau part seul, une fois Claude Code à jour. */
export const phraseHarnais = ({ version, minimum }: Harnais): string =>
  version ? `Claude Code ${version} is too old: Berlioz needs ${minimum}.` : "Claude Code isn't installed.";

/** Une source de la journée qui ne se lit plus. La raison entière se lit dans les réglages. `lu` : l'heure, déjà écrite. */
export function direSource(etat: SourceDuJour, lu: string | null): { phrase: string; geste: "reconnecter" | "reessayer" } | null {
  if (!etat.connecte || !etat.erreur) return null;
  if (etat.erreur_code === "refuse") return { phrase: "Sign-in refused.", geste: "reconnecter" };
  return { phrase: pasRelu(lu), geste: "reessayer" };
}
export const pasRelu = (lu: string | null): string => (lu ? `Not updated since ${lu}.` : "Not read yet.");
