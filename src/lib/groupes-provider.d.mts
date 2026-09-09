// Types du groupement par provider. Module en .mjs pour rester chargeable par
// node (tests) ET par le navigateur - même patron que colonnes-planning.d.mts.

export interface ItemGroupable {
  id: string;
  nom?: string;
  provider?: string;
  /** Attribué / coché pour CET agent. Décide de l'ouverture initiale, jamais du tri. */
  actif?: boolean;
  [k: string]: unknown;
}

export interface GroupeProvider<T = ItemGroupable> {
  provider: string;
  nom: string;
  items: T[];
  nbItems: number;
  nbActifs: number;
  ouvertParDefaut: boolean;
}

/** Leviers règle 9 injectés par le composant (inertes sous node). */
export interface LeviersGroupes {
  triSuitActifs?: boolean;
  toutReplie?: boolean;
}

export declare function grouperParProvider<T extends ItemGroupable>(
  items: T[],
  nomsProviders?: Record<string, { nom: string }>,
  leviers?: LeviersGroupes,
): GroupeProvider<T>[];

export declare function compterGroupes(
  groupes: GroupeProvider[],
): { items: number; actifs: number };
