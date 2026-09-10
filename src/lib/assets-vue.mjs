// VUE DES ASSETS DU TABLEAU DE BORD PROJET : filtre par nom, tri par date.
// Selecteur PUR, en .mjs pour etre chargeable par node (tests) autant que par la
// webview - meme patron que colonnes-planning.mjs et contexte-detail.mjs.
//
// LE GROUPEMENT PAR FAMILLES A ETE RETIRE le 10/09 (recette Matteo, ordre
// 2026-09-10-1254). Il etait la reponse a "un dossier de projet melange des
// captures, des specs et des tableaux" ; a l'usage, la question posee devant
// cette page n'est pas "de quelle nature est ce document" mais "qu'est-ce qui a
// bouge", et les en-tetes coupaient la seule reponse en cinq morceaux. Une
// LISTE PLATE par date decroissante y repond en un coup d'oeil.
//
// Le code du groupement n'est pas conserve "au cas ou" : il n'a plus d'appelant,
// et un calcul sans appelant est du code mort qui se fait passer pour une
// fonctionnalite. L'absence de familles est donc une garantie STRUCTURELLE - il
// n'y a plus rien a saboter - et elle se verifie autrement : les symboles ont
// disparu, et le vecteur d'interface exige zero en-tete de famille a l'ecran.
//
// POURQUOI CE MODULE EXISTE. Ces calculs vivaient dans le corps de
// ProjectDashboard.tsx. Ils y etaient invisibles a tout instrument : on ne peut
// pas exiger d'un composant React sous node qu'il dise dans quel ORDRE il a
// rendu ses vignettes. Sortis ici, ils ont des vecteurs, et leurs deux leviers
// (regle 9) peuvent etre tires.
//
// CE QUE LE MOTEUR FAIT, ET QUE CE MODULE NE REFAIT PAS. Le scan
// (sidecar/src/projects/scan.mjs) DECOUVRE les documents et les rend tries par
// CHEMIN (scan.mjs:190). Ce tri-la est son determinisme et il reste : la surface
// telephone lit la meme liste. L'ordre de LECTURE a l'ecran est une affaire
// d'ecran, il se decide ici et nulle part ailleurs.

/** Nom de fichier depuis un chemin absolu, sans dependre de node:path (ce module
 *  tourne aussi dans la webview). Windows comme POSIX. */
export function nomAsset(chemin) {
  const bouts = String(chemin ?? "").split(/[\\/]/);
  return bouts[bouts.length - 1] || String(chemin ?? "");
}

/**
 * TRI PAR DATE DE MODIFICATION DECROISSANTE - le plus recent en premier
 * (demande Matteo, ordre 2026-09-10-0025).
 *
 * Comparaison de CHAINES et non de Date : `mtime` est un ISO UTC produit par
 * `st.mtime.toISOString()` (scan.mjs:185), donc de longueur et de fuseau fixes -
 * son ordre lexicographique EST son ordre chronologique, sans allouer 2N objets
 * Date par rendu. Egalite tranchee par le chemin : sans ce second critere, deux
 * fichiers ecrits dans la meme milliseconde changeraient de place d'un rendu a
 * l'autre.
 */
export function parDateDesc(a, b) {
  const ma = a?.mtime ?? "";
  const mb = b?.mtime ?? "";
  if (ma !== mb) return ma < mb ? 1 : -1;
  return String(a?.path ?? "").localeCompare(String(b?.path ?? ""));
}

/** Tri d'AVANT ce chantier : l'ordre du moteur, par chemin. Sert de branche au
 *  levier `assets-tri-par-chemin` - le defaut qu'on corrige, pas un defaut
 *  invente. */
function parChemin(a, b) {
  return String(a?.path ?? "").localeCompare(String(b?.path ?? ""));
}

/**
 * FILTRE PAR NOM DE FICHIER, insensible a la casse, sur le nom AFFICHE par la
 * vignette (jamais sur le chemin complet : taper "projets" ne doit pas rendre
 * tout le dossier parce que le mot est dans la racine).
 *
 * Une requete blanche rend la liste D'ORIGINE, la meme reference, pas une copie
 * filtree qui se trouverait etre complete : un espace tape par accident ne fait
 * pas disparaitre la page.
 *
 * LEVIER `assets-recherche-inerte` : le filtre rend tout, quoi qu'on tape. La
 * barre de recherche est alors PEINTE et ne cherche pas - c'est le defaut le
 * plus probable d'un champ cable a la va-vite, et celui qu'aucun typecheck ne
 * voit.
 */
export function filtrerAssets(assets, requete, leviers = {}) {
  const liste = Array.isArray(assets) ? assets : [];
  if (leviers.rechercheInerte) return liste;
  const q = String(requete ?? "").trim().toLowerCase();
  if (!q) return liste;
  return liste.filter((a) => nomAsset(a?.path).toLowerCase().includes(q));
}

/**
 * LA LISTE A RENDRE : plate, triee par date de modification DECROISSANTE.
 *
 * Un seul ordre, pour toute la section. C'est la moitie que le groupement
 * perdait : avec des familles, "le plus recent en haut" n'etait vrai qu'A
 * L'INTERIEUR d'une famille, et le document modifie il y a deux minutes pouvait
 * se lire en bas de page derriere trois familles plus anciennes. Le tri etait
 * faux a l'echelle ou on le regarde. A plat, l'echelle du tri et l'echelle du
 * regard sont la meme.
 *
 * Rend une COPIE : `sort` mute en place, et la liste d'entree est celle du
 * digest - la trier sur place ferait dependre le rendu suivant de celui-ci.
 *
 * Le `kind` n'entre plus dans le calcul, donc AUCUN document ne peut etre perdu
 * par un type inconnu : la garde « Autres » du groupement n'a plus d'objet, elle
 * a disparu avec ce qu'elle rattrapait.
 *
 * LEVIER `assets-tri-par-chemin` : le tri retombe sur l'ordre du moteur (par
 * chemin). C'est EXACTEMENT le comportement d'avant le 10/09 ; le vecteur qui
 * exige "le plus recent est le premier de la page" doit rougir sous ce levier,
 * sinon il ne mesure pas le tri.
 */
export function listerAssets(assets, leviers = {}) {
  const liste = Array.isArray(assets) ? assets : [];
  return [...liste].sort(leviers.triSuitLeChemin ? parChemin : parDateDesc);
}
