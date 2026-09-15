// Types de l'auto-layout du graphe d'agents. Module en .mjs pour rester
// chargeable par node (vecteur) ET par le navigateur. Meme patron que
// colonnes-planning.d.mts / trafic-fil.d.mts.

/** Un centre de noeud, en unites du canvas logique (SVG). */
export interface Position {
  x: number;
  y: number;
}

export interface OptionsLayout {
  largeur?: number;
  hauteur?: number;
  /** Distance entre deux centres de noeuds voisins (horizontal / vertical). */
  pasX?: number;
  pasY?: number;
}

/**
 * Place les slugs sur une grille centree dans le cadre. Deterministe : meme
 * liste (meme ordre) + memes options => memes positions. La cle est le slug.
 */
export declare function autoLayout(
  slugs: string[],
  opts?: OptionsLayout,
): Map<string, Position>;

/** Une route de fil : la polyligne et ses deux ports [depart, arrivee]. */
export interface Route {
  points: Position[];
  ports: Position[];
}

/** Route orthogonale bord a bord entre deux cartes : segments horizontaux/verticaux, un port a chaque bout. */
export declare function routerEntreCartes(
  a: Position,
  b: Position,
  carte: { l: number; h: number },
  decalages?: { decalageA?: number; decalageB?: number },
): Route;

/** Toutes les routes du graphe (cle "a\tb"), ports d'un meme cote repartis. */
export declare function routerGraphe(
  aretes: [string, string][],
  positions: Map<string, Position>,
  carte: { l: number; h: number },
): Map<string, Route>;

/** Trait plein si un echange a circule dans la fenetre, pointille sinon. */
export declare function styleArete(
  cleArete: string,
  dernierTrafic: Record<string, number> | null | undefined,
  now: number,
  fenetreMs: number,
): "plein" | "pointille";

/** Point a la fraction t (0..1) de la LONGUEUR de la polyligne (dot qui circule). */
export declare function pointSurTrajet(points: Position[], t: number): Position;

/** Vue du canvas : translation (x,y) en pixels + echelle k. */
export interface Vue {
  x: number;
  y: number;
  k: number;
}

/** Positions effectives : les memorisees priment, sinon l'auto ; nouvel agent = auto. */
export declare function fusionnerPositions(
  slugs: string[],
  auto: Map<string, Position>,
  overrides: Map<string, Position>,
): Map<string, Position>;

/** Le pointeur a-t-il depasse le seuil (clic vs drag) ? */
export declare function depasseSeuil(dx: number, dy: number, seuil: number): boolean;

/** Zoom autour d'un point ecran : le point monde sous le curseur reste fixe. */
export declare function zoomAutourDe(
  vue: Vue,
  ptEcran: Position,
  facteur: number,
  min: number,
  max: number,
): Vue;
