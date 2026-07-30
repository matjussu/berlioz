// Declarations pour le module partage moteur/interface `fenetres-quota.mjs`.
// Meme motif que `status-agent.d.mts` : le module reste en .mjs pour etre
// importable tel quel par le sidecar, et tsc verrouille son usage cote bureau.

export interface FenetreQuota {
  type: string;
  utilisation: number | null;
  statut?: string | null;
  reinitialise_a?: string | null;
  mesure_a?: string | null;
  amorce?: boolean;
}

export interface RetenueQuota extends FenetreQuota {
  /** Identifiant d'horizon : "cinq-heures", "sept-jours", ou "autre:<type>". */
  horizon: string;
  libelle: string;
  /** "Opus", "Sonnet", ou null sur la fenetre generique. */
  precision: string | null;
  /** Types ecartes par la selection dans le meme horizon. */
  concurrentes: string[];
}

export declare const HORIZONS: { id: string; libelle: string; types: string[] }[];
export declare const PRECISION: Record<string, string>;
export declare function horizonDe(type: string): { id: string; libelle: string; types: string[] };
export declare function plusContraignantes(fenetres: FenetreQuota[]): RetenueQuota[];
