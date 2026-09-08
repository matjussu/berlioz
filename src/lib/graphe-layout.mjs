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
