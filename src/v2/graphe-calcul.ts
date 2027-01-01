// Le graphe : qui est relié à qui, où se posent les cartes, par où passent les
// traits. Fonctions pures ; les positions sont des centres de cartes, l'agent
// principal à l'origine.

import { estAllume } from "./agents.ts";
import type { FicheAgent } from "./types.ts";

export type Pos = { x: number; y: number };
/** `libre` : hors de la hiérarchie, deux agents qui se sont écrit. */
export type Lien = { parent: string; enfant: string; libre?: true };

export const CARTE = { l: 244, h: 92 };
/** D'un agent de travail au suivant : la carte, le retrait de ses équipiers, et de l'air. */
const PAS_X = 300;
const RANG_TRAVAIL = 196;
const RETRAIT = 44;
const PREMIER_EQUIPIER = 156;
const PAS_EQUIPIER = 124;
const AIR = 16;

/** Les traits : un équipier vers celui qui l'a allumé, un agent de travail vers le
 *  principal, avec qui il échange (contrat, section 7). Tout persistant peut écrire à
 *  tous : ces traits-là n'existent qu'entre deux agents qui se sont écrit (`echanges`),
 *  sinon tout serait relié à tout. Agents allumés seulement. */
export function liensDe(agents: FicheAgent[], echanges: { de: string; vers: string }[] = []): Lien[] {
  const la = new Map(agents.filter(estAllume).map((a) => [a.nom, a]));
  const principal = [...la.values()].find((a) => a.type === "principal");
  const liens = [...la.values()].flatMap((a): Lien[] => {
    const parent = a.parent ?? (a.type === "travail" ? principal?.nom : undefined);
    return parent && la.has(parent) ? [{ parent, enfant: a.nom }] : [];
  });
  for (const { de, vers } of echanges) {
    if (de === vers || !la.has(de) || !la.has(vers)) continue;
    if (liens.some((l) => (l.parent === de && l.enfant === vers) || (l.parent === vers && l.enfant === de))) continue;
    // Du persistant vers l'agent de travail, et entre pareils dans l'ordre des noms : une réponse
    // ne retourne pas le trait.
    const rang = (nom: string) => `${Number(la.get(nom)!.type === "travail")}${nom}`;
    const [parent, enfant] = rang(de) < rang(vers) ? [de, vers] : [vers, de];
    liens.push({ parent, enfant, libre: true });
  }
  return liens;
}

const seTouchent = (a: Pos, b: Pos) =>
  Math.abs(a.x - b.x) < CARTE.l + AIR && Math.abs(a.y - b.y) < CARTE.h + AIR;

/** Place les cartes. Celles que l'utilisateur a posées (`posees`) ne bougent pas. Les
 *  autres gardent la case reçue à leur arrivée (`cases`) : qu'un agent s'éteigne ne
 *  déplace personne. Un nouveau prend la première case libre.
 *
 *  La case d'un équipier se compte depuis son agent, et le suit quand on le déplace. */
export function placer(
  agents: FicheAgent[],
  posees: Record<string, Pos>,
  cases: Map<string, Pos>,
): { positions: Map<string, Pos>; cases: Map<string, Pos> } {
  const la = agents.filter(estAllume);
  const parents = new Map(liensDe(agents).map((l) => [l.enfant, l.parent]));
  const equipiers = la.filter((a) => a.type === "equipier" && parents.has(a.nom));
  const racines = la.filter((a) => !equipiers.includes(a));
  const positions = new Map<string, Pos>();
  const suite = new Map<string, Pos>();
  const libre = (p: Pos) => ![...positions.values()].some((q) => seTouchent(p, q));
  const garder = (nom: string, origine: Pos) => {
    const c = cases.get(nom);
    if (c) suite.set(nom, c);
    const p = posees[nom] ?? (c && { x: origine.x + c.x, y: origine.y + c.y });
    if (p) positions.set(nom, p);
  };
  const chercher = (nom: string, origine: Pos, essai: (i: number) => Pos) => {
    if (positions.has(nom)) return;
    for (let i = 0; ; i++) {
      const c = essai(i);
      const p = { x: origine.x + c.x, y: origine.y + c.y };
      if (!libre(p) && i < 200) continue;
      suite.set(nom, c);
      positions.set(nom, p);
      return;
    }
  };

  const zero = { x: 0, y: 0 };
  // Tout ce qui a déjà sa place d'abord : un nouveau ne doit se poser sur personne.
  racines.forEach((a) => garder(a.nom, zero));
  equipiers.forEach((a) => {
    const origine = positions.get(parents.get(a.nom)!);
    if (origine) garder(a.nom, origine);
  });
  for (const a of racines) {
    if (a.type === "principal") chercher(a.nom, zero, (i) => ({ x: 0, y: -i * RANG_TRAVAIL }));
    // Sur le rang du principal, de chaque côté de lui.
    else if (a.type === "persistant") chercher(a.nom, zero, (i) => ({ x: PAS_X * (i % 2 ? -(i + 1) / 2 : i / 2 + 1), y: 0 }));
    // Au centre, puis de chaque côté : le premier reste sous le principal.
    else chercher(a.nom, zero, (i) => ({ x: PAS_X * (i % 2 ? (i + 1) / 2 : -i / 2), y: RANG_TRAVAIL }));
  }
  for (const a of equipiers) {
    chercher(a.nom, positions.get(parents.get(a.nom)!)!, (i) => ({ x: RETRAIT, y: PREMIER_EQUIPIER + i * PAS_EQUIPIER }));
  }
  return { positions, cases: suite };
}

/** Un trait libre s'écarte de ceux de la hiérarchie, qui partagent leur tronc. */
const ECART = 22;

/** Le trait d'une carte à l'autre, à angles droits, d'un bord à l'autre. */
export function tracer(p: Pos, e: Pos, libre = false): Pos[] {
  const dx = e.x - p.x;
  const dy = e.y - p.y;
  if (libre && Math.abs(dy) < CARTE.h + AIR && Math.abs(dx) > PAS_X + AIR) {
    // Une carte peut se trouver entre les deux : on passe par-dessus.
    const haut = Math.min(p.y, e.y) - CARTE.h / 2 - ECART * Math.round(Math.abs(dx) / PAS_X - 1);
    const s = Math.sign(dx) * ECART;
    return [{ x: p.x + s, y: p.y - CARTE.h / 2 }, { x: p.x + s, y: haut }, { x: e.x - s, y: haut }, { x: e.x - s, y: e.y - CARTE.h / 2 }];
  }
  if (libre && Math.abs(dy) >= CARTE.h + AIR) {
    const s = Math.sign(dy);
    const x = Math.sign(dx || 1) * ECART;
    const [y1, y2] = [p.y + (s * CARTE.h) / 2, e.y - (s * CARTE.h) / 2];
    const m = (y1 + y2) / 2 - s * ECART;
    return [{ x: p.x + x, y: y1 }, { x: p.x + x, y: m }, { x: e.x - x, y: m }, { x: e.x - x, y: y2 }];
  }
  // Sous son agent et en retrait : on descend le long de sa gauche, on entre par le flanc.
  if (dy >= CARTE.h && dx > 30 && dx < CARTE.l) {
    const x = p.x - CARTE.l / 2 + 20;
    return [{ x, y: p.y + CARTE.h / 2 }, { x, y: e.y }, { x: e.x - CARTE.l / 2, y: e.y }];
  }
  if (Math.abs(dy) >= CARTE.h + AIR) {
    const s = Math.sign(dy);
    const y1 = p.y + (s * CARTE.h) / 2;
    const y2 = e.y - (s * CARTE.h) / 2;
    if (dx === 0) return [{ x: p.x, y: y1 }, { x: e.x, y: y2 }];
    const m = (y1 + y2) / 2;
    return [{ x: p.x, y: y1 }, { x: p.x, y: m }, { x: e.x, y: m }, { x: e.x, y: y2 }];
  }
  const s = Math.sign(dx) || 1;
  const x1 = p.x + (s * CARTE.l) / 2;
  const x2 = e.x - (s * CARTE.l) / 2;
  if (dy === 0) return [{ x: x1, y: p.y }, { x: x2, y: e.y }];
  const m = (x1 + x2) / 2;
  return [{ x: x1, y: p.y }, { x: m, y: p.y }, { x: m, y: e.y }, { x: x2, y: e.y }];
}

export type Vue = { x: number; y: number; k: number };
const MARGE = 28;

/** En dessous, une carte ne se lit plus. */
const LISIBLE = 0.62;

/** La vue qui montre toutes les cartes, sans jamais les grossir. Si elles n'y tiennent
 *  pas en restant lisibles, elle se centre sur la première. */
export function cadrer(positions: Iterable<Pos>, largeur: number, hauteur: number): Vue {
  const l = [...positions];
  if (!l.length || !largeur || !hauteur) return { x: largeur / 2, y: hauteur / 2, k: 1 };
  const xs = l.map((p) => p.x);
  const ys = l.map((p) => p.y);
  const [x1, x2] = [Math.min(...xs) - CARTE.l / 2, Math.max(...xs) + CARTE.l / 2];
  const [y1, y2] = [Math.min(...ys) - CARTE.h / 2, Math.max(...ys) + CARTE.h / 2];
  const k = Math.min(1, (largeur - 2 * MARGE) / (x2 - x1), (hauteur - 2 * MARGE) / (y2 - y1));
  if (k < LISIBLE) {
    const c = l[0];
    return { x: largeur / 2 - c.x * LISIBLE, y: hauteur / 2 - c.y * LISIBLE, k: LISIBLE };
  }
  return { x: largeur / 2 - ((x1 + x2) / 2) * k, y: hauteur / 2 - ((y1 + y2) / 2) * k, k };
}

/** Ce qui reste libre entre une carte ramenée en vue et le bord de la fiche. */
const BORD = 12;

/** De combien la vue doit glisser vers la gauche pour qu'une carte tienne dans les `visibles` premiers pixels. */
export function glissement(vue: Vue, carte: Pos, visibles: number): number {
  const gauche = vue.x + (carte.x - CARTE.l / 2) * vue.k;
  return Math.max(0, Math.min(gauche + CARTE.l * vue.k + BORD - visibles, gauche - BORD));
}
