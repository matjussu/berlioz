// Les formes du contrat (docs/v2/CONTRAT.md, sections 4, 5 et 12).

export type EtatAgent = "demarre" | "travaille" | "t-attend" | "libre" | "eteint" | "interrompu";
/** `persistant` : un agent que l'utilisateur garde, sans mission. Le principal en est un, le seul obligatoire. */
export type TypeAgent = "principal" | "persistant" | "travail" | "equipier";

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

/** Pourquoi un agent est `interrompu`. Un champ null : le service ne sait pas, la fenêtre n'en dit rien. */
export type Interruption = {
  /** `limite-usage` et `fournisseur` : Claude a coupé le tour, le programme vit encore. */
  cause: "programme-arrete" | "jamais-pret" | "pas-repris" | "limite-usage" | "fournisseur" | "memoire" | null;
  quand: string | null;
  en_tour: boolean | null;
  /** Vrai ne dit pas que c'est lui qui a arrêté l'agent. */
  ordinateur_redemarre: boolean | null;
  code: number | null;
  signal: string | number | null;
  /** La phrase à montrer. */
  erreur: string | null;
  /** Ce que Claude Code a écrit lui-même. */
  detail?: string | null;
  /** Quand la limite revient. */
  retour?: string | null;
  /** Quand Berlioz relancera l'agent ; null : il ne repartira pas seul. */
  reprise_prevue?: string | null;
  /** Essai après une panne : « try 2 of 3 ». Rempli seulement quand il est prévu. */
  essai?: number | null;
  /** Seul, sans `essai` : Berlioz a renoncé après autant d'essais. */
  essais?: number | null;
  /** Faux sur la première des deux fiches d'un arrêt : la raison et la reprise suivent. Absent : complète. */
  expliquee?: boolean;
};

/** Ce que `dossier.examiner` dit d'un dossier avant d'y ouvrir un agent : des noms et des chemins. */
export type Examen = {
  dossier: string;
  /** Pourquoi `agent.ouvrir` refuserait, ou null. */
  refus: string | null;
  agents: Pick<FicheAgent, "nom" | "nom_affiche" | "type" | "etat">[];
  /** Le dossier pour lequel Claude Code demandera la confiance, ou null. */
  confiance: string | null;
  /** Ouvertes hors de Berlioz. Vide ne prouve pas qu'il n'y en a pas. */
  sessions: { nom: string | null; depuis: string | null }[];
  regles: { chemin: string; type: string }[];
  reglages: string[];
  mcp: { nom: string; origine: "utilisateur" | "dossier" }[];
  greffons: string[];
};

export type FicheAgent = {
  /** L'identifiant : il ne change jamais, et ne se montre pas (voir `nomDe`). */
  nom: string;
  nom_affiche: string;
  type: TypeAgent;
  dossier: string;
  projet: string | null;
  mission: string | null;
  parent: string | null;
  etat: EtatAgent;
  depuis: string;
  /** Ce que l'agent attend de l'utilisateur quand il est `t-attend`. */
  question: string | null;
  /** L'agent qu'il attend, son tour fini ; il reste `travaille`. */
  attend: string | null;
  interruption: Interruption | null;
  jauge?: Jauge | null;
  /** Les gestes des dix dernières minutes ; absent tant que le service ne les donne pas. */
  activite?: Geste[] | null;
};

/** `version` null : le programme est absent. `convient` faux avec une version : trop ancien. */
export type Harnais = { nom: string; version: string | null; minimum: string; convient: boolean };
/** Un fichier de Berlioz qu'il n'arrive plus à lire. `message` : la phrase à montrer. */
export type Abime = { quoi: "agent" | "mission" | "automatisation" | "notes"; nom: string; fichier: string; message: string };
/** `commit` : celui de l'installation ; null depuis les sources. */
export type EtatService = { version: string; commit?: string | null; dossier: string; harnais: Harnais[]; abimes?: Abime[] };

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
  equipiers: { nom: string; role: string | null; etat: string }[];
  /** Les arrêts du service pendant un tour, le plus ancien d'abord. `heure` null : tué sans pouvoir la noter.
   *  `reprise` null : Berlioz ne lui a pas dit de reprendre. */
  coupures: { heure: string | null; reprise: string | null; cause?: "service" | "limite-usage" | "fournisseur" }[];
  close: string | null;
};

/** `mission.md`, lu par le service : ce que l'agent en écrit. */
export type Sections = {
  objectif: string;
  taches: Tache[];
  /** `agent` : celui qu'il attend, tel que l'agent l'a écrit ; null s'il ne l'a pas nommé. */
  attente: { type: "ordre" | "reponse" | "agent"; question: string | null; agent?: string | null } | null;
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
  /** Relancer seul un agent coupé par sa limite d'usage ou par une panne de Claude. Absent : oui. */
  reprise_limite?: boolean;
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

export type Horaire = { type: "interval"; minutes: number } | { type: "daily"; heure: string } | { type: "weekly"; jours: string[]; heure: string };
export type Cible = { agent: string } | { nouvel_agent: { projet: string | null } };
/** Un passage. `reussi` : null en cours, true texte remis (pas travail fait), false abandonné.
 *  `prevu` : null pour un lancement à la main. `agent` : celui qui a reçu le texte. */
export type Passage = { heure: string; prevu: string | null; reussi: boolean | null; pourquoi: string | null; agent: string | null };
/** Une ligne de `automatisations.lister`. */
export type Automatisation = {
  slug: string;
  phrase: string;
  horaire: Horaire;
  cible: Cible;
  texte: string;
  /** Toute l'automatisation, relue par Berlioz en une phrase. */
  en_clair: string;
  active: boolean;
  prochain: string | null;
  passages: Passage[];
  en_cours: boolean;
};
/** `automatisations.interpreter` : ce que Berlioz a compris d'une phrase. null : pas compris. */
export type Compris = { nom: string; phrase: string; horaire: Horaire | null; cible: Cible | null; texte: string; en_clair: string | null; problemes: string[] };

/** Une source de l'accueil. `erreur` vient avec la dernière lecture, elle ne l'efface pas. */
type Branchee = { connecte: true; lu: string | null; erreur: string | null; /** Absent : un service qui ne le dit pas encore. */ erreur_code?: "refuse" | "injoignable" | "autre" | null };
export type EvenementDuJour = { debut: string; fin: string; titre: string; lieu: string | null; journee: boolean };
export type Email = { de: string; objet: string; heure: string | null; lu: boolean };
export type Agenda = { connecte: false } | (Branchee & { evenements: EvenementDuJour[] });
export type Emails = { connecte: false } | (Branchee & { compte: string | null; non_lus: number | null; derniers: Email[] });
export type SourceDuJour = { connecte: false } | Branchee;
/** `aujourdhui.lire`. */
export type Aujourdhui = { agenda: Agenda; emails: Emails };
/** `fichier.lire`. */
export type Fichier = { chemin: string; nom: string; taille: number; texte: string; tronque: boolean };
/** `artefact.image`. */
export type ImageArtefact = { chemin: string; nom: string; taille: number; type: string; base64: string };

/** `dossiers.lister` : les sous-dossiers visibles, sous le dossier personnel. */
export type Dossiers = { chemin: string; parent: string | null; dossiers: string[] };

/** Une ligne de `projets.lister`. */
export type ResumeProjet = { nom: string; dossier: string; missions_ouvertes: number; derniere_activite: string | null };
export type MissionProjet = Pick<Faits, "titre" | "agent" | "etat" | "ouverte" | "close"> & { fiche: string };
export type Projet = ResumeProjet & {
  description: string | null;
  etat: string;
  liens: Lien[];
  documents: { nom: string; chemin: string }[];
  missions: MissionProjet[];
  ou_en_est_on: { texte: string; heure: string } | null;
  decisions: { date: string | null; texte: string }[];
  artefacts: { nom: string; chemin: string; type: string }[];
  /** Ce que la dernière mission close a laissé. */
  reste: { agent: string; lignes: string[] } | null;
  git: { commits: { sha: string; heure: string; auteur: string; sujet: string }[]; langages: { nom: string; pct: number }[] } | null;
};

/** Ni refusé ni remis : Berlioz l'a accepté, et il n'est pas arrivé. */
export type LigneCourrier = {
  heure: string;
  de: string;
  vers: string;
  /** Une ligne, 200 caractères au plus. */
  debut: string;
  /** Le message, avec ses retours à la ligne. Absent des lignes écrites avant que le service le garde. */
  texte?: string;
  /** Le service n'a pas gardé la fin de `texte`. */
  coupe?: boolean;
  refuse: boolean;
  remis: boolean;
};

export type Evenement = { event: string; params: Record<string, unknown> };
