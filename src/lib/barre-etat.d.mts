// Types de la barre d'etat 1n et du detail du contexte 1q + 1r (lot 2c).

export type EtatCellule = "mesure" | "non-mesure" | "conserve" | "sans-objet";

export interface Cellule {
  cle: "contexte" | "modele" | "plan" | "sous-agents" | "canal" | "tour";
  libelle: string;
  etat: EtatCellule;
  valeur: string | number | null;
  ratio?: number;
  tokens?: number | null;
  fenetre?: number | null;
  enCours?: string | null;
  sousAgentMasque?: boolean;
  coupe?: boolean;
  direct?: boolean;
}

export interface CompteursSession {
  entree: number;
  sortie: number;
  cache_lu: number;
  cache_cree: number;
  tours: number;
  duree_ms: number;
  cout_usd: number;
}

export interface EntreeLegende {
  nom: string;
  tokens: number;
  pct: number;
  pastille: "encre" | "hachure" | "hachure-orange" | "orange" | "cadre";
  detail?: string[];
}

export interface Damier {
  unite: number;
  cases: string[];
  legende: EntreeLegende[];
  libre: { tokens: number; pct: number };
}

export declare const CASES_DAMIER: number;

export declare function cellulesBarre(
  e?: {
    arrete?: boolean;
    /** Le tour est en cours selon le statut du moteur (`working`), pas `observed.busy`. */
    enCours?: boolean;
    observed?: unknown;
    canal?: { connector: string; down?: boolean } | null;
    tourDebut?: string | null;
    maintenant?: number;
  },
  o?: { sabote?: boolean; modeleEcho?: boolean },
): Cellule[];

export declare function compteursSession(
  usage:
    | {
        input_tokens?: number;
        output_tokens?: number;
        cache_read_input_tokens?: number;
        cache_creation_input_tokens?: number;
        cost_usd?: number;
        turns?: number;
        duration_ms?: number;
      }
    | null
    | undefined,
  o?: { sabote?: boolean },
): CompteursSession | null;

export declare function damierContexte(
  e: { repartition: { categories: { name: string; tokens: number }[] } | null; fenetre: number | null },
  o?: { cases?: number },
): Damier | null;

export declare function chronometre(ms: number): string;
