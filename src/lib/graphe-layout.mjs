// AUTO-LAYOUT DES NOEUDS DU GRAPHE D'AGENTS (Lot 1, 2026-09-08).
//
// La page GRAPH place les agents sur un canvas pannable/zoomable. Une position
// peut etre MEMORISEE par l'utilisateur (localStorage, Lot 4) ; a defaut - au
// premier rendu, ou pour un agent qui vient d'apparaitre - elle est DERIVEE ici.
//
// GRILLE CENTREE, ESPACEMENT FIXE. Mesure du 09/08 (oracle sur la 1re capture) :
// une grille etalee bord-a-bord poussait quatre noeuds aux quatre COINS de
// l'ecran, le centre vide - ca ne se lit pas comme un graphe, et une arete
// relierait deux coins en traversant tout le vide. On pose donc un bloc a PAS
// FIXE, centre sur le canvas : les noeuds se groupent au milieu (les aretes du
// Lot 2 y restent compactes et lisibles), et le pan/zoom du Lot 4 sert quand le
// bloc depasse la vue - c'est le modele d'un canvas, pas d'un tableau qui remplit.
//
// POURQUOI UNE GRILLE, et pas un cercle. Les aretes du Lot 2 sont routees a angle
// droit (orthogonal). Une grille aligne les noeuds sur des colonnes et des lignes,
// ce qui donne aux segments horizontaux/verticaux des appuis naturels ; un cercle
// forcerait chaque arete a biaiser. La grille est aussi la plus simple a rendre
// DETERMINISTE et testable hors navigateur.
//
// PUR ET DETERMINISTE : aucune source exterieure, aucun aleatoire. Meme liste de
// slugs (meme ordre) + memes options => memes positions. L'ordre suit
// `state.order` (stable cote roster), donc un agent garde sa case tant que sa
// place dans la liste ne bouge pas.
//
// GARANTIE STRUCTURELLE (regle 9) : deux noeuds ne se superposent jamais, PAR
// CONSTRUCTION - chaque index tombe sur une case (col,row) unique. Ce n'est pas
// un reglage qu'on pourrait relacher, c'est la forme du calcul ; le vecteur
// graphe-layout.test.mjs l'asserte directement. Pas de levier de sabotage ici :
// inventer un sabotage sur de la geometrie pure prouverait autre chose.

/**
 * Place une liste de slugs sur une grille a pas fixe, centree dans le cadre.
 *
 * @param {string[]} slugs  ordre d'affichage (state.order). Determine la case.
 * @param {{largeur?:number,hauteur?:number,pasX?:number,pasY?:number}} [opts]
 *   largeur/hauteur : dimensions du canvas logique (unites SVG), pour centrer.
 *   pasX/pasY : distance entre deux centres de noeuds voisins (horizontal/vertical).
 * @returns {Map<string,{x:number,y:number}>} centre de chaque noeud, keyed par slug.
 */
export function autoLayout(slugs, { largeur = 1000, hauteur = 700, pasX = 320, pasY = 200 } = {}) {
  const positions = new Map();
  const n = Array.isArray(slugs) ? slugs.length : 0;
  if (n === 0) return positions;

  const cols = Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);

  // Bloc CENTRE : le milieu de la grille coincide avec le milieu du canvas. Le
  // coin haut-gauche du bloc se deduit de sa taille totale, pas d'une marge fixe.
  const x0 = largeur / 2 - ((cols - 1) * pasX) / 2;
  const y0 = hauteur / 2 - ((rows - 1) * pasY) / 2;

  slugs.forEach((slug, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    positions.set(slug, { x: x0 + col * pasX, y: y0 + row * pasY });
  });

  return positions;
}

// ---------------------------------------------------------------------------
// ROUTAGE ORTHOGONAL DES ARETES (Lot 2, 08/09).
//
// Le graphe de communication se dessine a angle droit, jamais en biais : c'est
// le langage brutaliste de Berlioz (rayon zero, segments francs). Une arete
// diagonale prend une route en Z - horizontal jusqu'au MILIEU en X, vertical,
// puis horizontal - et ses deux COUDES sont des JONCTIONS, que l'ecran marque
// d'un carre vermillon. Deux noeuds alignes (meme x ou meme y) donnent un
// segment droit sans jonction. Le milieu en X (pas en Y) est un choix : la
// grille d'auto-layout aligne les noeuds par lignes, donc un coude vertical au
// milieu croise le moins de cartes.
//
// PUR. On route entre deux CENTRES ; l'ecran pose les aretes DERRIERE les cartes
// (opaques), donc la partie visible part du bord de chaque carte. La fonction ne
// connait pas les cartes : elle ne fait que de la geometrie.

/**
 * Route orthogonale entre deux points (centres de noeuds).
 * @param {{x:number,y:number}} a
 * @param {{x:number,y:number}} b
 * @returns {{points:{x:number,y:number}[], jonctions:{x:number,y:number}[]}}
 *   `points` : la polyligne (a ... b), tous segments horizontaux ou verticaux.
 *   `jonctions` : les coudes (a marquer). Vide si l'arete est droite.
 */
export function routerArete(a, b) {
  // Alignes : un seul segment droit, aucun coude.
  if (a.x === b.x || a.y === b.y) return { points: [a, b], jonctions: [] };
  // Diagonale : coude vertical au milieu en X. Deux jonctions.
  const midX = (a.x + b.x) / 2;
  const j1 = { x: midX, y: a.y };
  const j2 = { x: midX, y: b.y };
  return { points: [a, j1, j2, b], jonctions: [j1, j2] };
}

/**
 * Style d'une arete selon la FRAICHEUR du trafic. Trait PLEIN si un echange a
 * circule sur ce lien dans la fenetre ; POINTILLE sinon (lien existant mais
 * silencieux). La source de trafic (buffer des bus.message) arrive au Lot 3 ;
 * au Lot 2 la map est vide, donc tout est pointille - honnete (aucun trafic
 * observe encore), jamais un faux "actif".
 *
 * @param {string} cleArete            clef canonique de l'arete (ex "a\tb")
 * @param {Record<string,number>|null} dernierTrafic  clef -> timestamp (ms) du dernier echange
 * @param {number} now                 maintenant (ms)
 * @param {number} fenetreMs           largeur de la fenetre de fraicheur
 * @returns {"plein"|"pointille"}
 */
export function styleArete(cleArete, dernierTrafic, now, fenetreMs) {
  const t = dernierTrafic ? dernierTrafic[cleArete] : undefined;
  return t != null && now - t <= fenetreMs ? "plein" : "pointille";
}

/**
 * Point a la fraction `t` (0..1) de la LONGUEUR de la polyligne routee. Sert au
 * point vermillon qui circule le long d'une arete pendant un echange (Lot 3).
 *
 * PAR LONGUEUR, pas par index de segment : sur une route en Z, deux segments de
 * tailles differentes ne doivent pas se parcourir a la meme vitesse - le point
 * avancerait par a-coups aux coudes. On interpole donc sur la distance reelle.
 * `t` est borne a [0,1] (un point qui deborde la fin n'existe pas sur l'arete).
 *
 * @param {{x:number,y:number}[]} points  la polyligne (sortie de routerArete)
 * @param {number} t                      fraction du parcours, 0 = depart, 1 = arrivee
 * @returns {{x:number,y:number}}
 */
export function pointSurTrajet(points, t) {
  if (!points?.length) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  const tt = Math.max(0, Math.min(1, t));

  const seg = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    seg.push(d);
    total += d;
  }
  if (total === 0) return points[0];

  let reste = tt * total;
  for (let i = 0; i < seg.length; i++) {
    if (reste <= seg[i]) {
      const f = seg[i] === 0 ? 0 : reste / seg[i];
      const a = points[i];
      const b = points[i + 1];
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
    reste -= seg[i];
  }
  return points[points.length - 1];
}

// ---------------------------------------------------------------------------
// PAN / ZOOM / DRAG (Lot 4). Positions effectives, seuil clic-vs-drag, zoom.
// ---------------------------------------------------------------------------

/**
 * Positions EFFECTIVES des noeuds : les positions MEMORISEES (drag utilisateur,
 * relues du localStorage) PRIMENT, sinon l'auto-layout. Un nouvel agent, qui n'a
 * pas de position memorisee, prend donc son placement auto (auto-layout). Un
 * override d'un agent ABSENT du roster est ignore : on ne place que ce qui existe.
 *
 * @param {string[]} slugs               les agents a placer (state.order)
 * @param {Map<string,{x,y}>} auto        positions auto-layout
 * @param {Map<string,{x,y}>} overrides   positions memorisees (drag / localStorage)
 * @returns {Map<string,{x:number,y:number}>}
 */
export function fusionnerPositions(slugs, auto, overrides) {
  const out = new Map();
  for (const slug of slugs ?? []) {
    const o = overrides?.get ? overrides.get(slug) : undefined;
    const a = auto?.get ? auto.get(slug) : undefined;
    const p = o ?? a;
    if (p) out.set(slug, p);
  }
  return out;
}

/**
 * Le pointeur a-t-il DEPASSE le seuil de deplacement ? En-deca = clic (on ouvre
 * l'agent), au-dela = drag (on deplace le noeud). C'est ce qui distingue un clic
 * d'un glisser sur une meme cible - sans ce seuil, tout micro-mouvement pendant le
 * clic ouvrirait ET deplacerait.
 */
export function depasseSeuil(dx, dy, seuil) {
  return Math.hypot(dx, dy) > seuil;
}

/**
 * Zoom autour d'un point ECRAN : le point du MONDE sous le curseur reste fixe (on
 * zoome "vers" le curseur, pas vers le coin). `vue = { x, y, k }` (translation x/y
 * en pixels, echelle k). `facteur` multiplie k, borne a [min, max].
 */
export function zoomAutourDe(vue, ptEcran, facteur, min, max) {
  const k2 = Math.max(min, Math.min(max, vue.k * facteur));
  const wx = (ptEcran.x - vue.x) / vue.k;
  const wy = (ptEcran.y - vue.y) / vue.k;
  return { x: ptEcran.x - wx * k2, y: ptEcran.y - wy * k2, k: k2 };
}
