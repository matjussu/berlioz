// Les formes du contrat (docs/v2/CONTRAT.md, sections 4, 5 et 12).

export type EtatAgent = "demarre" | "travaille" | "t-attend" | "libre" | "eteint" | "interrompu";
export type TypeAgent = "principal" | "travail" | "equipier";

/** Le quota vaut pour le compte entier : la fenêtre montre le plus récent reçu. */
export type Quota = { cinq_heures_pct: number | null; semaine_pct: number | null };

export type Jauge = {
  contexte_pct: number | null;
  modele: string | null;
  effort: string | null;
  quota?: Quota | null;
};

/** Un outil utilisé, classé par ce qu'il fait (contrat, section 6). */
export type Geste = { heure: string; sens: "lecture" | "ecriture" | "delegation" | "commit" };

export type Note = { id: string; texte: string; fait: boolean; creee: string };
export type Lien = { nom: string; url: string };

export type FicheAgent = {
  nom: string;
  type: TypeAgent;
  dossier: string;
  projet: string | null;
  mission: string | null;
  parent: string | null;
  etat: EtatAgent;
  depuis: string;
  /** Ce que l'agent attend de l'utilisateur quand il est `t-attend`. */
  question: string | null;
  jauge?: Jauge | null;
  /** Les gestes des dix dernières minutes ; absent tant que le service ne les donne pas. */
  activite?: Geste[] | null;
};

export type Evenement = { event: string; params: Record<string, unknown> };
