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

/** Route orthogonale (a ... b) : segments horizontaux/verticaux, coudes = jonctions. */
export declare function routerArete(
  a: Position,
  b: Position,
): { points: Position[]; jonctions: Position[] };

/** Trait plein si un echange a circule dans la fenetre, pointille sinon. */
export declare function styleArete(
  cleArete: string,
  dernierTrafic: Record<string, number> | null | undefined,
  now: number,
  fenetreMs: number,
): "plein" | "pointille";

/** Point a la fraction t (0..1) de la LONGUEUR de la polyligne (dot qui circule). */
export declare function pointSurTrajet(points: Position[], t: number): Position;
