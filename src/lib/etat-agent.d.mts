// Types des états fins d'un agent (Lot 5, puis la pause de l'ordre 2053). Module
// en .mjs pour rester chargeable par node (vecteur etat-agent.test.mjs) ET par le
// front. Patron chat-inbound / contexte-detail.

import type { AgentStatus } from "./agentHost";

/** État fin dérivé. `libelle` n'est présent que pour les états DÉRIVÉS (En file,
 *  En pause par endormissement, Erreur par sortie en échec) ; pour un statut
 *  ordinaire, l'appelant lit la table de ChipEtat. `sortie` : l'erreur vient d'une
 *  sortie en échec (health.state "dead"), pas d'un statut error vivant. */
export interface StatutAffiche {
  cle: string | null;
  libelle?: string;
  raison?: string;
  position?: number | null;
  sortie?: boolean;
}

/** Applique un event de cycle de vie aux drapeaux d'affichage de l'agent. */
export declare function appliquerLifecycle(
  agent: AgentStatus,
  event: { event?: string; params?: Record<string, unknown> },
): AgentStatus;

/** État fin dérivé (en file / endormi / erreur par sortie en échec / statut
 *  ordinaire). `sante` : `observed.health.state`. */
export declare function statutAffiche(
  agent: AgentStatus | null | undefined,
  opts?: { sante?: string | null },
): StatutAffiche;

/** La ligne d'heure de l'écran d'état : préfixe et instant de sortie mesuré
 *  (`stopped_at`), ou `iso` null. `sabote` : levier `pause-heure-de-rendu`. */
export interface HeureEtat {
  prefixe: "En pause" | "Erreur";
  iso: string | null;
}

export declare function heureEtat(
  agent: AgentStatus | null | undefined,
  opts?: { sante?: string | null; sabote?: boolean; maintenant?: number },
): HeureEtat | null;
