// Types des gestes de cycle de vie d'une fiche (lot 2a).

import type { AgentStatus } from "./agentHost";

export interface GestePrincipal {
  action: "endormir" | "reveiller" | "relancer";
  libelle: string;
  actif: boolean;
  /** Pourquoi le geste est desactive ; null quand il est offert. */
  raison: string | null;
}

export interface GestesCycle {
  principal: GestePrincipal;
  arreter: { actif: boolean; raison: string | null };
}

/** `sabote` (injecte depuis uiSabotaged("endormi-comme-arrete")) fait retomber
 *  un endormi sur son statut ordinaire. */
export declare function gestesCycle(
  agent: AgentStatus | null | undefined,
  opts?: { sabote?: boolean },
): GestesCycle;
