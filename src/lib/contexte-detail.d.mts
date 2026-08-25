// Types du sélecteur pur du panneau de détail du contexte (Lot 4). Module en
// .mjs pour rester chargeable par node (vecteur contexte-detail.test.mjs) ET par
// le front. Même patron que chat-inbound.mjs / arbitrage.mjs.

import type { ContexteUsageDetail } from "./agentHost";

/** Répartition façon /context, tirée de getContextUsage (Lot 3). */
export type RepartitionContexte = Pick<ContexteUsageDetail, "categories" | "mcpTools" | "memoryFiles">;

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
