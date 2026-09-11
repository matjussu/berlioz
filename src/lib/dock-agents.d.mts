// Types du dock des fiches d'agent (lot 2a). Module en .mjs pour rester
// chargeable par node (vecteur dock-agents.test.mjs) ET par le front.

export interface Dock {
  /** Slugs des fiches ouvertes, dans l'ordre d'ouverture (gauche a droite). */
  ouverts: string[];
  /** La fiche lue, depliee a sa largeur ; les autres sont en bande. */
  lue: string | null;
}

export interface Disposition {
  lue: number;
  bande: number;
  compacte: boolean;
  total: number;
  maxLue: number;
}

export interface DernierMessage {
  qui: "toi" | "agent" | "pair";
  texte: string;
  nature: string;
  at: string | null;
}

export declare const MAX_FICHES: number;
export declare const LARGEUR_DEFAUT: number;
export declare const LARGEUR_MIN: number;
export declare const BANDE: number;
export declare const BANDE_COMPACTE: number;
export declare const FOND_VISIBLE: number;
export declare const LARGEUR_REGLAGES: number;

export declare function dockVide(): Dock;
export declare function ouvrirFiche(
  dock: Dock,
  slug: string,
  opts?: { max?: number },
): { dock: Dock; deja: boolean; ecartee: string | null };
export declare function deplierFiche(dock: Dock, slug: string): Dock;
export declare function fermerFiche(dock: Dock, slug: string): Dock;
export declare function restreindreDock(dock: Dock, connus: Iterable<string>): Dock;
export declare function disposition(p: { n: number; largeur: number; dispo: number }): Disposition;
export declare function cleDock(workspace: string | null | undefined): string;
export declare function serialiserDock(dock: Dock, largeur: number): string;
export declare function lireDock(
  brut: string | null | undefined,
  connus: Iterable<string>,
): { dock: Dock; largeur: number };
export declare function dernierMessage(messages: unknown[] | null | undefined): DernierMessage | null;
