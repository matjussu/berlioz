// Types du fil enrichi (Lot 6). Module en .mjs pour rester chargeable par node
// (vecteur fil-enrichi.test.mjs) ET par le front. Patron etat-agent / contexte-detail.

import type { ObservedState } from "./agentHost";

export interface ActiviteEnCours {
  busy: boolean;
  reflechit: boolean;
  outil: { name: string; id: string; started_at: string } | null;
  shells: { id: string; command: string; started_at: string }[];
}

/** Activité en cours dérivée de l'observabilité. `sabote` (injecté depuis
 *  uiSabotaged) affiche "réfléchit" à tort. */
export declare function activiteEnCours(
  observed: ObservedState | null | undefined,
  opts?: { sabote?: boolean },
): ActiviteEnCours;

/** Début ISO du tour courant, ou null si absent/périmé (garde anti faux-vert :
 *  une durée du tour ne s'affiche jamais depuis un début qui n'est plus le bon). */
export declare function debutTourValide(
  messages: ReadonlyArray<{ role?: string; done?: boolean; at?: string }> | null | undefined,
): string | null;
