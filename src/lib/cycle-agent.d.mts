// Types des gestes de cycle de vie d'une fiche (lot 2a, puis la pause de l'ordre 2053).

import type { AgentStatus } from "./agentHost";

export interface GestePrincipal {
  action: "endormir";
  libelle: string;
  actif: boolean;
  /** Pourquoi le geste est desactive ; null quand il est offert. */
  raison: string | null;
}

export interface GestesCycle {
  /** null sur l'ecran d'etat (pause, erreur, en file) : la reprise est portee par
   *  le corps de la fiche, l'en-tete n'en offre pas. */
  principal: GestePrincipal | null;
  arreter: { actif: boolean; raison: string | null };
}

/** `sante` : `observed.health.state` (une sortie en echec est une erreur). */
export declare function gestesCycle(
  agent: AgentStatus | null | undefined,
  opts?: { sante?: string | null },
): GestesCycle;
