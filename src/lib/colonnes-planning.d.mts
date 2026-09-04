// Types de la derivation des 4 colonnes du planning. Module en .mjs pour rester
// chargeable par node (vecteur) ET par le navigateur. Meme patron que
// plan-agent.d.mts / trafic-fil.d.mts.

import type { OrderView, ObservedState, Arbitrage, PlanningLine, PlanningCarte } from "./agentHost";

/** En cours : le plan vivant prime (`source:"plan"`) ; sinon l'ordre acked. */
export interface EnCoursCarte {
  source: "plan" | "ordre";
  ordre: OrderView | null;
}

/** Bloquee : la carte DIT qui elle attend - Matteo (arbitrage) ou Jarvis (ordre). */
export interface BloqueeCarte {
  attend: "matteo" | "jarvis";
  nbArbitrages: number;
  ordre: OrderView | null;
}

/** Livree : l'ordre + le badge "sur main" (Lot C). */
export interface LivreeCarte {
  ordre: OrderView;
  /** undefined = aucun badge (projet non-dev sans depot). */
  badge_sur_main: boolean | undefined;
}

export interface ColonnesAgent {
  backlog: PlanningCarte[];
  enCours: EnCoursCarte | null;
  bloquee: BloqueeCarte | null;
  livree: LivreeCarte[];
  /** TOUTES les closes (done, en-cours OU bloquee) : archivees hors colonne live, revelees par le toggle. */
  livreeArchivees: LivreeCarte[];
}

export interface EntreesColonnes {
  agents?: string[];
  planning?: PlanningLine[];
  ordres?: OrderView[];
  observed?: Record<string, ObservedState>;
  arbitrages?: Arbitrage[] | null;
}

/** Leviers regle 9 INJECTES (le composant passe uiSabotaged(...), inerte en node). */
export interface LeviersColonnes {
  livreeIgnoreDone?: boolean;
  badgeToujours?: boolean;
  carteSansAgentPasse?: boolean;
  /** Reintroduit l'ancien comportement : En cours + Bloquee ignorent clos (une carte close y reste). */
  enCoursIgnoreClos?: boolean;
}

export declare function deriverColonnes(
  entrees?: EntreesColonnes,
  leviers?: LeviersColonnes,
): { lignes: string[]; parAgent: Map<string, ColonnesAgent> };

// ---- AGREGATION PAR COLONNE (layout kanban) : chaque carte GARDE son agent. ----
export interface CarteBacklogAgg {
  agent: string;
  ref: string;
  titre: string;
}
export interface CarteEnCoursAgg {
  agent: string;
  source: "plan" | "ordre";
  ordre: OrderView | null;
}
export interface CarteBloqueeAgg {
  agent: string;
  attend: "matteo" | "jarvis";
  nbArbitrages: number;
  ordre: OrderView | null;
}
export interface CarteLivreeAgg {
  agent: string;
  ordre: OrderView;
  badge_sur_main: boolean | undefined;
}
export interface ColonnesAgregees {
  backlog: CarteBacklogAgg[];
  encours: CarteEnCoursAgg[];
  bloquee: CarteBloqueeAgg[];
  livree: CarteLivreeAgg[];
  livreeArchivees: CarteLivreeAgg[];
}

export declare function agregerParColonne(derive: {
  lignes: string[];
  parAgent: Map<string, ColonnesAgent>;
}): ColonnesAgregees;
