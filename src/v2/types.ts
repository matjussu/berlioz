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

export type EtatTache = "a-faire" | "en-cours" | "t-attend" | "fait";
export type Tache = { etat: EtatTache; texte: string };

/** `faits.json` : ce que Berlioz sait de la mission. */
export type Faits = {
  titre: string | null;
  projet: string | null;
  agent: string;
  ouverte: string;
  ouverte_par: string;
  dossier: string;
  etat: "ouverte" | "en-cloture" | "close" | "interrompue";
  sans_fin: boolean;
  equipiers: { nom: string; role: string | null; etat: string }[];
  close: string | null;
};

/** `mission.md`, lu par le service : ce que l'agent en écrit. */
export type Sections = {
  objectif: string;
  taches: Tache[];
  attente: { type: "ordre" | "reponse"; question: string | null } | null;
  journal: string[];
  /** Le texte sous chacun des cinq titres, ceux qui manquent sont absents. */
  compte_rendu: Record<string, string>;
};
export type Mission = { faits: Faits | null; texte: string; sections: Sections };

/** `berlioz.json`. */
export type Reglages = {
  dossier_projets: string | null;
  principal: { nom?: string | null; dossier?: string | null } | null;
  liens: Lien[];
  projets: string[];
};

/** `capot.lire` : ce que la session d'un agent a chargé. null : pas encore connu. */
export type Capot = {
  constate: boolean;
  harnais: { nom: string; version: string | null };
  lance: string | null;
  commande: string[] | null;
  consigne: string | null;
  reglages: { fichier: string; signaux: string[]; permissions: string[] } | null;
  fichiers: { chemin: string; type: string | null; taille: number | null }[];
  mcp: { nom: string; etat: "branche" | "en-echec"; outils: number }[] | null;
  skills: string[] | null;
};

/** Une ligne de `projets.lister`. */
export type ResumeProjet = { nom: string; dossier: string; missions_ouvertes: number; derniere_activite: string | null };
export type MissionProjet = Pick<Faits, "titre" | "agent" | "etat" | "ouverte" | "close" | "sans_fin"> & { fiche: string };
export type Projet = ResumeProjet & {
  description: string | null;
  etat: string;
  liens: Lien[];
  documents: { nom: string; chemin: string }[];
  missions: MissionProjet[];
  /** Ce que la dernière mission close a laissé. */
  reste: { agent: string; lignes: string[] } | null;
  git: { commits: { sha: string; heure: string; auteur: string; sujet: string }[]; langages: { nom: string; pct: number }[] } | null;
};

/** Ni refusé ni remis : Berlioz l'a accepté, et il n'est pas arrivé. */
export type LigneCourrier = { heure: string; de: string; vers: string; debut: string; refuse: boolean; remis: boolean };

export type Evenement = { event: string; params: Record<string, unknown> };
