// Sélecteur PUR du panneau de détail du contexte (Lot 4, détail-au-clic).
//
// Le panneau qui s'ouvre au clic sur la jauge lit ce que Lot 3 a DÉJÀ mesuré :
// `context.usage_detail` (la réponse getContextUsage, source unique) pour la
// répartition façon /context, et `st.usage` pour tokens/coût/tours/durée. Il ne
// mesure rien lui-même, il PROJETTE. Pur et testable, partagé front/vecteurs
// (même intention que chat-inbound.mjs et arbitrage.mjs).
//
// RÈGLE (règle 9) : une valeur NON MESURÉE ne s'affiche pas comme mesurée. Une
// répartition n'existe que si getContextUsage l'a rendue (usage_detail présent,
// source "mesure") ; sinon null (NonMesure), jamais une répartition fabriquée.
// Le levier `contexte-detail-invente` (injecté ici, car uiSabotage est
// localStorage-only et inerte en node) fabrique une répartition sans mesure : le
// vecteur unitaire doit alors rougir.

/**
 * Répartition façon /context depuis getContextUsage (Lot 3).
 * @returns {{categories: any[], mcpTools: any[], memoryFiles: any[]} | null}
 *   null = NonMesure (getContextUsage n'a rien rendu d'exploitable).
 */
export function repartitionContexte(context, { sabote = false } = {}) {
  const detail = context?.usage_detail;
  const mesure = context?.source === "mesure" && detail != null;

  if (!mesure) {
    if (sabote) {
      // FORME INTERDITE : une répartition fabriquée sans mesure.
      return { categories: [{ name: "Contexte", tokens: 0, color: "#808080" }], mcpTools: [], memoryFiles: [] };
    }
    return null;
  }

  return {
    categories: Array.isArray(detail.categories) ? detail.categories : [],
    mcpTools: Array.isArray(detail.mcpTools) ? detail.mcpTools : [],
    memoryFiles: Array.isArray(detail.memoryFiles) ? detail.memoryFiles : [],
  };
}

/**
 * Résumé tokens/coût/tours/durée depuis st.usage (mesuré aux messages result).
 * @returns null tant qu'aucun tour n'a eu lieu (turns 0) : des zéros ne
 *   s'affichent pas comme une mesure.
 */
export function resumeUsage(usage) {
  if (!usage || (usage.turns ?? 0) === 0) return null;
  return {
    tokens_in: usage.input_tokens ?? 0,
    tokens_out: usage.output_tokens ?? 0,
    cache: (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
    cout_usd: usage.cost_usd ?? 0,
    tours: usage.turns ?? 0,
    duree_ms: usage.duration_ms ?? 0,
  };
}
