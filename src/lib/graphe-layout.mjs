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
// ROUTAGE ORTHOGONAL DES FILS, BORD A BORD (lot 2 du 08/09, refait au lot 5 V7).
//
// Le graphe de communication se dessine a angle droit, jamais en biais : c'est
// le langage brutaliste de Berlioz (rayon zero, segments francs). Depuis le lot 5
// de la refonte V7, le fil part du BORD de la carte et non de son centre, comme la
// maquette (`berlioz-graph.html` l.152-168) : ses deux bouts sont des PORTS, que
// l'ecran marque d'un carre d'encre. Avant, la route allait de centre a centre,
// passait sous les cartes opaques, et ses COUDES portaient un carre vermillon ;
// le lot 5 les retire (un orange sans action a faire contredit la regle de
// l'orange).
//
// L'AXE DOMINANT choisit la sortie. Plus d'ecart horizontal que vertical : le fil
// sort par les flancs et coude verticalement au milieu en X. Sinon il sort par le
// haut ou le bas et coude horizontalement au milieu en Y. A egalite, les flancs.
// Deux ports alignes sur l'axe de sortie donnent un segment droit.
//
// PLUSIEURS FILS SUR UN MEME COTE NE PARTAGENT PAS LEUR PORT (routerGraphe). Vu sur
// la premiere capture du lot 5 (15/09, etoile depuis jarvis) : jarvis->cm et
// jarvis->vera sortaient du meme port et se confondaient jusqu'au coude, si bien
// qu'on ne pouvait plus lire LEQUEL des deux portait un echange. Les ports d'un
// cote sont donc repartis le long de ce cote, dans l'ordre de la position de
// l'autre bout (le fil qui monte prend le port du haut) : ils ne se croisent pas
// en sortant. Reste possible, et non traite : deux coudes de fils DIFFERENTS qui
// tombent sur la meme verticale ou la meme horizontale.
//
// PUR. Ces fonctions ne connaissent des cartes que leurs centres et leur taille.

/**
 * Route orthogonale bord a bord entre deux cartes.
 * @param {{x:number,y:number}} a  centre de la carte de depart
 * @param {{x:number,y:number}} b  centre de la carte d'arrivee
 * @param {{l:number,h:number}} carte  largeur et hauteur d'une carte
 * @param {{decalageA?:number,decalageB?:number}} [decalages]  deplacement de chaque
 *   port le long de son cote, depuis le milieu du cote (0 = milieu)
 * @returns {{points:{x:number,y:number}[], ports:{x:number,y:number}[]}}
 *   `points` : la polyligne du port de a au port de b, segments horizontaux ou verticaux.
 *   `ports` : les deux bouts [depart, arrivee], chacun sur le bord de sa carte.
 */
export function routerEntreCartes(a, b, { l, h }, { decalageA = 0, decalageB = 0 } = {}) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    const p1 = { x: a.x + (dx >= 0 ? l / 2 : -l / 2), y: a.y + decalageA };
    const p2 = { x: b.x + (dx >= 0 ? -l / 2 : l / 2), y: b.y + decalageB };
    if (p1.y === p2.y) return { points: [p1, p2], ports: [p1, p2] };
    const mx = (p1.x + p2.x) / 2;
    return { points: [p1, { x: mx, y: p1.y }, { x: mx, y: p2.y }, p2], ports: [p1, p2] };
  }
  const p1 = { x: a.x + decalageA, y: a.y + (dy >= 0 ? h / 2 : -h / 2) };
  const p2 = { x: b.x + decalageB, y: b.y + (dy >= 0 ? -h / 2 : h / 2) };
  if (p1.x === p2.x) return { points: [p1, p2], ports: [p1, p2] };
  const my = (p1.y + p2.y) / 2;
  return { points: [p1, { x: p1.x, y: my }, { x: p2.x, y: my }, p2], ports: [p1, p2] };
}

/** Cote par lequel un fil quitte la carte centree en `depuis` pour aller vers `vers`. */
function coteDeSortie(depuis, vers) {
  const dx = vers.x - depuis.x;
  const dy = vers.y - depuis.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "droite" : "gauche";
  return dy >= 0 ? "bas" : "haut";
}

/**
 * Route TOUS les fils du graphe, les ports d'un meme cote d'une carte repartis le
 * long de ce cote. Deterministe : l'ordre des aretes en entree ne change rien.
 * @param {[string,string][]} aretes  paires canoniques (a<b), comme graphe.lire
 * @param {Map<string,{x:number,y:number}>} positions  centres des cartes
 * @param {{l:number,h:number}} carte
 * @returns {Map<string,{points:{x:number,y:number}[], ports:{x:number,y:number}[]}>}
 *   cle "a\tb" -> route de a vers b. Une arete dont un bout n'a pas de position
 *   n'est pas routee : on n'invente pas de point d'accroche.
 */
export function routerGraphe(aretes, positions, carte) {
  const paires = [];
  const cotes = new Map(); // "slug\tcote" -> les bouts de fil qui y sortent
  for (const [a, b] of aretes ?? []) {
    const pa = positions?.get(a);
    const pb = positions?.get(b);
    if (!pa || !pb) continue;
    const cle = `${a}\t${b}`;
    paires.push({ cle, pa, pb });
    for (const [slug, ici, autre, bout] of [
      [a, pa, pb, 0],
      [b, pb, pa, 1],
    ]) {
      const cote = coteDeSortie(ici, autre);
      const k = `${slug}\t${cote}`;
      if (!cotes.has(k)) cotes.set(k, []);
      cotes.get(k).push({ cle, bout, autre, flanc: cote === "droite" || cote === "gauche" });
    }
  }
  const decalages = new Map(); // "cle\tbout" -> decalage le long du cote
  for (const groupe of cotes.values()) {
    const flanc = groupe[0].flanc;
    groupe.sort((u, v) => {
      const d = flanc
        ? u.autre.y - v.autre.y || u.autre.x - v.autre.x
        : u.autre.x - v.autre.x || u.autre.y - v.autre.y;
      if (d) return d;
      return u.cle < v.cle ? -1 : u.cle > v.cle ? 1 : u.bout - v.bout;
    });
    const longueur = flanc ? carte.h : carte.l;
    groupe.forEach((u, i) => {
      decalages.set(`${u.cle}\t${u.bout}`, ((i + 1) / (groupe.length + 1) - 0.5) * longueur);
    });
  }
  const routes = new Map();
  for (const { cle, pa, pb } of paires) {
    routes.set(
      cle,
      routerEntreCartes(pa, pb, carte, {
        decalageA: decalages.get(`${cle}\t0`),
        decalageB: decalages.get(`${cle}\t1`),
      }),
    );
  }
  return routes;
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
 * paquet qui longe un fil pendant un echange (lot 3 du 08/09, paquet V7 au lot 5).
 *
 * PAR LONGUEUR, pas par index de segment : sur une route en Z, deux segments de
 * tailles differentes ne doivent pas se parcourir a la meme vitesse - le point
 * avancerait par a-coups aux coudes. On interpole donc sur la distance reelle.
 * `t` est borne a [0,1] (un point qui deborde la fin n'existe pas sur l'arete).
 *
 * @param {{x:number,y:number}[]} points  la polyligne (sortie de routerEntreCartes)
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
