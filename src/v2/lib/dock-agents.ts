// Les fiches ouvertes, celle qu'on lit, la largeur de chacune, et ce qui s'en mémorise. Quatre au plus : la
// fiche lue garde sa largeur, les autres se replient en bandes et se déplient au clic.

export interface Dock {
  /** Les agents dont la fiche est ouverte, dans l'ordre d'ouverture. */
  ouverts: string[];
  /** La fiche lue ; les autres sont en bande. */
  lue: string | null;
}

export const MAX_FICHES = 4;
export const LARGEUR_DEFAUT = 480;
export const LARGEUR_MIN = 380;
export const BANDE = 168;
export const BANDE_COMPACTE = 64;
/** Ce qui reste toujours visible à côté des fiches, dès qu'il y en a deux. */
export const FOND_VISIBLE = 260;
/** La part de la zone qu'une fiche seule occupe au plus, puis celle où la poignée s'arrête. */
const PLAFOND_SEULE = 0.96;
const PLAFOND_POIGNEE = 0.92;

const dernier = (liste: string[]) => liste[liste.length - 1] ?? null;

export const dockVide = (): Dock => ({ ouverts: [], lue: null });

/** Ouvre la fiche d'un agent et la donne à lire. Au-delà de quatre, la plus anciennement ouverte se ferme. */
export function ouvrirFiche(dock: Dock, nom: string): Dock {
  if (!nom) return dock;
  if (dock.ouverts.includes(nom)) return { ouverts: dock.ouverts, lue: nom };
  return { ouverts: [...dock.ouverts, nom].slice(-MAX_FICHES), lue: nom };
}

/** Ferme une fiche. Si c'était la fiche lue, on lit la dernière ouverte. */
export function fermerFiche(dock: Dock, nom: string): Dock {
  if (!dock.ouverts.includes(nom)) return dock;
  const ouverts = dock.ouverts.filter((n) => n !== nom);
  return { ouverts, lue: dock.lue !== nom ? dock.lue : dernier(ouverts) };
}

/** Les largeurs pour `n` fiches dans une zone de `dispo` px, quand la poignée demande `largeur` pour la
 *  fiche lue. À l'étroit, les bandes perdent d'abord leur message (`compacte`), puis la fiche lue cède,
 *  jamais sous 380. `maxLue` : la borne haute de la poignée. */
export function disposition({ n, largeur, dispo }: { n: number; largeur: number; dispo: number }) {
  const d = Math.max(0, Math.floor(dispo || 0));
  const voulu = Math.max(LARGEUR_MIN, Math.round(largeur || LARGEUR_DEFAUT));
  if (n <= 0) return { lue: 0, bande: 0, compacte: false, total: 0, maxLue: 0 };
  const k = n - 1;
  if (k === 0) {
    const maxLue = Math.min(Math.floor(d * PLAFOND_SEULE), Math.max(LARGEUR_MIN, Math.floor(d * PLAFOND_POIGNEE)));
    const lue = Math.min(voulu, maxLue);
    return { lue, bande: 0, compacte: false, total: lue, maxLue };
  }
  const plafond = d - FOND_VISIBLE;
  const maxLue = Math.max(LARGEUR_MIN, plafond - k * BANDE_COMPACTE);
  const lue = Math.min(voulu, maxLue);
  const bande = lue + k * BANDE <= plafond ? BANDE : BANDE_COMPACTE;
  return { lue, bande, compacte: bande === BANDE_COMPACTE, total: lue + k * bande, maxLue };
}

export function serialiserDock(dock: Dock, largeur: number): string {
  return JSON.stringify({ agents: dock.ouverts, agent: dock.lue, width: `${Math.round(largeur)}px` });
}

/** Relit ce qui a été mémorisé. Ce qui ne se relit pas retombe sur le défaut, jamais sur une erreur ; les
 *  agents disparus et les doublons sont retirés. */
export function lireDock(brut: string | null | undefined, connus: Iterable<string>): { dock: Dock; largeur: number } {
  let o: { agents?: unknown; agent?: string; width?: string } | null = null;
  try {
    o = JSON.parse(brut ?? "null");
  } catch {
    // Illisible : le défaut.
  }
  const c = new Set<unknown>(connus);
  const ouverts = [...new Set<string>(Array.isArray(o?.agents) ? o.agents : [])].filter((n) => c.has(n)).slice(0, MAX_FICHES);
  const w = parseInt(o?.width ?? "", 10);
  return {
    dock: { ouverts, lue: o?.agent && ouverts.includes(o.agent) ? o.agent : dernier(ouverts) },
    largeur: w >= LARGEUR_MIN ? w : LARGEUR_DEFAUT,
  };
}
