export declare const FENETRES: Readonly<{ livraisonH: number; rituelsH: number; silenceH: number }>;
export declare const MAX_LIGNES: number;

export interface ProchainRituel {
  genre: "automation" | "rituel";
  slug: string;
  libelle: string;
  /** Prochaine occurrence, en ms. */
  a: number;
  /** "HH:MM" pour un rituel quotidien ; null pour une automatisation. */
  heure: string | null;
}

export declare function livres<T extends { done_at?: string | null }>(ordres: T[] | null | undefined, t: number): T[];

export declare function prochainsRituels(
  automations: object[] | null | undefined,
  rituels: object[] | null | undefined,
  t: number,
): ProchainRituel[];

export declare function silencieux(
  order: string[] | null | undefined,
  activite: Record<string, { mesure?: boolean; entrees?: { at: string }[] }> | null | undefined,
  t: number,
  o?: { sabote?: boolean },
): { silencieux: { slug: string; depuis: string | null }[]; nonMesures: string[] };

export declare function lectureRepos<T extends { done_at?: string | null }>(e: {
  ordres?: T[];
  automations?: object[];
  rituels?: object[];
  order?: string[];
  activite?: Record<string, { mesure?: boolean; entrees?: { at: string }[] }>;
  t: number;
  sabote?: boolean;
}): {
  livres: T[];
  rituels: ProchainRituel[];
  silencieux: { slug: string; depuis: string | null }[];
  nonMesures: string[];
  affiche: boolean;
};
