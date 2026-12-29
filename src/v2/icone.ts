// L'icône d'un agent, jamais en noir et blanc : le dessin vient de src/lib/agentAvatar.ts,
// et un tirage sans couleur est repeint, forme pour forme, dans une rampe colorée.

import { avatarAgent } from "../lib/agentAvatar.ts";

type Rvb = [number, number, number];

/** Du sombre au clair sans retour : l'ordre des gris, donc le contraste du dessin, est gardé.
 *  Les bouts ne sont ni noirs ni blancs. */
const RAMPES: Rvb[][] = [
  ["#0b4f9e", "#1e7fd6", "#12a05a", "#4fe08a", "#d6ffe8"],
  ["#3b1cbf", "#a01cd6", "#ff1f4b", "#ff5ea8", "#ffd0e0"],
  ["#3f4a2e", "#6b7a45", "#c8a415", "#f5c518", "#fbe58a"],
].map((r) => r.map(lire));

function lire(hex: string): Rvb {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rvb;
}
const ecart = (c: Rvb) => Math.max(...c) - Math.min(...c);
/** Sous cet écart entre ses composantes, une teinte se lit comme un gris. */
const GRIS = 48;

export const sansCouleur = (svg: string): boolean =>
  (svg.match(/#[0-9a-f]{6}/gi) ?? []).every((c) => ecart(lire(c)) < GRIS);

function repeindre(svg: string, rampe: Rvb[]): string {
  return svg.replace(/#[0-9a-f]{6}/gi, (hex) => {
    const [r, v, b] = lire(hex);
    const x = ((0.2126 * r + 0.7152 * v + 0.0722 * b) / 255) * (rampe.length - 1);
    const i = Math.min(rampe.length - 2, Math.floor(x));
    return `#${rampe[i].map((c, k) => Math.round(c + (rampe[i + 1][k] - c) * (x - i)).toString(16).padStart(2, "0")).join("")}`;
  });
}

const cache = new Map<string, string>();

export function iconeAgent(nom: string): string {
  let svg = cache.get(nom);
  if (!svg) {
    svg = avatarAgent(nom);
    if (sansCouleur(svg)) svg = repeindre(svg, RAMPES[[...nom].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % RAMPES.length]);
    cache.set(nom, svg);
  }
  return svg;
}
