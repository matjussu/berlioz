// Types du sélecteur pur du panneau de détail du contexte (Lot 4). Module en
// .mjs pour rester chargeable par node (vecteur contexte-detail.test.mjs) ET par
// le front. Même patron que chat-inbound.mjs / arbitrage.mjs.

import type { ContexteUsageDetail } from "./agentHost";

/** Répartition façon /context, tirée de getContextUsage (Lot 3). */
export type RepartitionContexte = Pick<ContexteUsageDetail, "categories" | "mcpTools" | "memoryFiles"> & {
  agents: NonNullable<ContexteUsageDetail["agents"]>;
};

/** Résumé de session projeté depuis st.usage. */
export interface ResumeUsage {
  tokens_in: number;
  tokens_out: number;
  cache: number;
  cout_usd: number;
  tours: number;
  duree_ms: number;
}

/** null = NonMesure (getContextUsage n'a rien rendu). `sabote` (injecté depuis
 *  uiSabotaged, localStorage-only) fabrique une répartition sans mesure. */
export declare function repartitionContexte(
  context: { source?: string | null; usage_detail?: ContexteUsageDetail | null } | null | undefined,
  opts?: { sabote?: boolean },
): RepartitionContexte | null;

/** null tant qu'aucun tour (turns 0). */
export declare function resumeUsage(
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
): ResumeUsage | null;

/** Les remplissages de la charte que la vue /context emploie (sous-lot C). */
export type TextureContexte = "encre" | "hachure" | "hachure-orange" | "orange" | "tiret" | "libre" | "cadre";

export interface LigneContexte {
  nom: string;
  tokens: number;
  texture: TextureContexte;
  /** Part de la fenetre a une decimale ; null pour une differee (hors total) ou sans fenetre. */
  pct: number | null;
  differee: boolean;
}

export interface SegmentContexte {
  nom: string;
  tokens: number;
  texture: TextureContexte;
  part: number;
  /** Seulement pour « Autres » : les categories qu'il additionne. */
  membres?: string[];
}

export interface SectionContexte<T> {
  nombre: number;
  tokens: number;
  elements: T[];
}

export interface VueContexte {
  total: number | null;
  fenetre: number | null;
  percent: number | null;
  segments: SegmentContexte[];
  lignes: LigneContexte[];
  outilsMcp: SectionContexte<RepartitionContexte["mcpTools"][number]> | null;
  agents: SectionContexte<RepartitionContexte["agents"][number]> | null;
  memoire: SectionContexte<RepartitionContexte["memoryFiles"][number]> | null;
}

export declare const SEUIL_AUTRES: number;
export declare const CATEGORIES_CONNUES: readonly string[];
export declare function textureCategorie(nom: string): TextureContexte;

/** null = NonMesure. Leviers : `differesComptes`, `inconnueAvalee`, `inventee`. */
export declare function vueContexte(
  context: { source?: string | null; usage_detail?: ContexteUsageDetail | null; window?: number | null; total_tokens?: number | null; percent?: number | null } | null | undefined,
  o?: { differesComptes?: boolean; inconnueAvalee?: boolean; inventee?: boolean },
): VueContexte | null;
