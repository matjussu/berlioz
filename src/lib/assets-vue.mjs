// VUE DES ASSETS DU TABLEAU DE BORD PROJET : filtre par nom, tri par date,
// groupement par famille. Selecteur PUR, en .mjs pour etre chargeable par node
// (tests) autant que par la webview - meme patron que colonnes-planning.mjs et
// contexte-detail.mjs.
//
// POURQUOI CE MODULE EXISTE. Ces trois calculs vivaient dans le corps de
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

/**
 * FAMILLES DE DOCUMENTS. Les documents scannes sont montres par nature (images,
 * textes, PDF, bureautique, donnees) plutot qu'en vrac : un dossier de projet
 * melange des captures, des specs et des tableaux, et les separer rend la page
 * lisible. Un type inconnu tombe dans "Autres" plutot que de disparaitre - meme
 * doctrine que « Non classe » : ce qu'on ne sait pas ranger reste visible.
 */
export const FAMILLES = [
  { titre: "Images", kinds: ["png", "jpg", "jpeg", "webp", "gif", "svg"] },
  { titre: "Textes", kinds: ["md", "txt"] },
  { titre: "PDF", kinds: ["pdf"] },
  { titre: "Bureautique", kinds: ["docx", "pptx", "xlsx"] },
  { titre: "Données", kinds: ["csv"] },
];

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
 * GROUPE LES ASSETS PAR FAMILLE, chaque famille triee par date decroissante, et
 * LES FAMILLES ELLES-MEMES ordonnees par leur document le plus recent.
 *
 * Cette derniere phrase est la moitie qu'on oublie : sans elle, "le plus recent
 * en haut" ne serait vrai qu'A L'INTERIEUR d'une famille, et le document
 * modifie il y a deux minutes pourrait se lire en bas de page derriere trois
 * familles plus anciennes - le tri serait faux a l'echelle ou on le regarde.
 *
 * LEVIER `assets-tri-par-chemin` : les deux tris retombent sur l'ordre du
 * moteur (par chemin) et les familles reprennent leur ordre fixe. C'est
 * EXACTEMENT le comportement d'avant ce chantier ; le vecteur qui exige "le plus
 * recent est le premier de la page" doit rougir sous ce levier, sinon il ne
 * mesure pas le tri.
 */
export function grouperAssets(assets, leviers = {}) {
  const liste = Array.isArray(assets) ? assets : [];
  const tri = leviers.triSuitLeChemin ? parChemin : parDateDesc;
  const reste = new Set(liste);
  const groupes = FAMILLES.map((f) => {
    // `filter` rend un tableau NEUF : le `sort` ne touche pas la liste d'entree.
    const items = liste.filter((a) => f.kinds.includes(a?.kind)).sort(tri);
    items.forEach((a) => reste.delete(a));
    return { titre: f.titre, items };
  }).filter((g) => g.items.length > 0);
  const autres = [...reste].sort(tri);
  if (autres.length) groupes.push({ titre: "Autres", items: autres });
  // Chaque famille est non vide ici (les vides sont deja filtrees), donc
  // `items[0]` existe : c'est son document le plus recent.
  if (leviers.triSuitLeChemin) return groupes;
  return groupes.sort((g1, g2) => parDateDesc(g1.items[0], g2.items[0]));
}
