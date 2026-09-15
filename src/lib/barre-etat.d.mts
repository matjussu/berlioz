// Types de la barre d'etat 1n et du detail du contexte 1q + 1r (lot 2c ; cellules
// conditionnelles et retrait du tour : ordre 2026-09-15-2053, sous-lot B).

export type EtatCellule = "mesure" | "non-mesure" | "conserve";

export interface Cellule {
  cle: "contexte" | "modele" | "plan" | "sous-agents" | "canal";
  libelle: string;
  etat: EtatCellule;
  valeur: string | number | null;
  ratio?: number;
  tokens?: number | null;
  fenetre?: number | null;
  enCours?: string | null;
  sousAgentMasque?: boolean;
  coupe?: boolean;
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

/** Contexte et modele toujours ; plan, sous-agents et canal quand ils ont quelque
 *  chose a dire. `masqueRempli` : levier `barre-masque-le-rempli`. */
export declare function cellulesBarre(
  e?: {
    arrete?: boolean;
    observed?: unknown;
    canal?: { connector: string; down?: boolean } | null;
  },
  o?: { sabote?: boolean; modeleEcho?: boolean; masqueRempli?: boolean },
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
