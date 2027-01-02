// La géométrie du graphe : le point qui court, le glisser, le zoom.

export interface Point {
  x: number;
  y: number;
}

/** La vue : translation en pixels et échelle. */
export interface Vue extends Point {
  k: number;
}

/** Le point à la fraction `t` (0 à 1) de la longueur du trait : par longueur, pas par segment, sinon il
 *  avancerait par à-coups aux coudes. */
export function pointSurTrajet(points: Point[], t: number): Point {
  if (!points.length) return { x: 0, y: 0 };
  const segments = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let reste = Math.max(0, Math.min(1, t)) * segments.reduce((s, d) => s + d, 0);
  for (const [i, d] of segments.entries()) {
    if (d > 0 && reste <= d) {
      const f = reste / d;
      const [a, b] = [points[i], points[i + 1]];
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
    reste -= d;
  }
  return points[points.length - 1];
}

/** En deçà du seuil, c'est un clic ; au-delà, un glisser. */
export function depasseSeuil(dx: number, dy: number, seuil: number): boolean {
  return Math.hypot(dx, dy) > seuil;
}

/** Zoom borné où le point sous le curseur reste sous le curseur. */
export function zoomAutourDe(vue: Vue, curseur: Point, facteur: number, min: number, max: number): Vue {
  const k = Math.max(min, Math.min(max, vue.k * facteur));
  const wx = (curseur.x - vue.x) / vue.k;
  const wy = (curseur.y - vue.y) / vue.k;
  return { x: curseur.x - wx * k, y: curseur.y - wy * k, k };
}
