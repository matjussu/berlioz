// Types des états fins d'un agent (Lot 5). Module en .mjs pour rester chargeable
// par node (vecteur etat-agent.test.mjs) ET par le front. Patron chat-inbound /
// contexte-detail.

import type { AgentStatus } from "./agentHost";

/** État fin dérivé. `libelle` n'est présent que pour les états FINS (Endormi /
 *  En file) ; pour un statut ordinaire, l'appelant lit STATUS_LABEL[cle]. */
export interface StatutAffiche {
  cle: string | null;
  libelle?: string;
  raison?: string;
  position?: number | null;
}

/** Applique un event de cycle de vie aux drapeaux d'affichage de l'agent. */
export declare function appliquerLifecycle(
  agent: AgentStatus,
  event: { event?: string; params?: Record<string, unknown> },
): AgentStatus;

/** État fin dérivé (en file / endormi / statut ordinaire). `sabote` (injecté
 *  depuis uiSabotaged) fait retomber un endormi sur son statut ordinaire. */
export declare function statutAffiche(
  agent: AgentStatus | null | undefined,
  opts?: { sabote?: boolean },
): StatutAffiche;
