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

/**
 * LES FAMILLES DU PIED DU TIROIR - ET CE N'EST PAS LE GROUPEMENT RETIRE.
 *
 * Le 10/09, `FAMILLES` et `grouperAssets` sont partis parce qu'ils COUPAIENT la
 * liste en cinq blocs a en-tetes, et que le tri n'etait alors juste qu'a
 * l'interieur de chaque bloc. Ce qui revient ici ne coupe rien : c'est un
 * COMPTE, en pied de tiroir, sous une liste qui reste plate. Le vecteur
 * d'interface continue d'exiger ZERO en-tete de famille dans la section Assets
 * (projets-ui.verif.mjs, P2bis) et cette exigence n'est pas touchee - ce compte
 * vit dans une autre surface, et il ne remet aucun en-tete nulle part.
 *
 * LES EXTENSIONS NE SONT PAS INVENTEES, et leur couverture est VERIFIEE. Elles
 * sont celles de la table retiree (commit 9fbfdd1 : images png/jpg/jpeg/webp/
 * gif/svg, textes md/txt, pdf, bureautique docx/pptx/xlsx, donnees csv),
 * regroupees selon les TROIS apercus que la maquette dessine - `pv--img`,
 * `pv--doc`, `pv--code` (berlioz-projets.html l.119-127). Garder six familles
 * sous trois vignettes aurait demande d'inventer un quatrieme et un cinquieme
 * dessin.
 *
 * Mesure du 13/09 : ces 13 extensions sont EXACTEMENT la liste blanche du scan
 * (`TYPES_DOCUMENTS`, scan.mjs l.64-78). Le pied de la maquette compte aussi du
 * JSON et du HTML ; le scan ne les surface jamais, les lister ici aurait ete du
 * decor. Un vecteur exige cette egalite dans les deux sens : le jour ou une
 * extension entre dans le scan sans entrer ici, il rougit, au lieu de la laisser
 * tomber en silence dans « autres ».
 */
export const FAMILLES_TIROIR = [
  { cle: "images", titre: "images", kinds: ["png", "jpg", "jpeg", "webp", "gif", "svg"] },
  { cle: "documents", titre: "documents", kinds: ["pdf", "docx", "pptx", "xlsx"] },
  { cle: "code", titre: "code", kinds: ["md", "txt", "csv"] },
];

/** La famille d'un type, « autres » pour ce qu'aucune ne reclame. Le repli
 *  existe pour que le compte ne PERDE jamais un document, pas parce qu'un cas
 *  connu y tombe : aujourd'hui aucun, par la mesure ci-dessus. */
function familleDe(kind) {
  const k = String(kind ?? "").toLowerCase();
  for (const f of FAMILLES_TIROIR) if (f.kinds.includes(k)) return f.cle;
  return "autres";
}

/**
 * LE COMPTE PAR FAMILLE, REEL - un passage sur CHAQUE document.
 *
 * CE QUE CETTE FONCTION REFUSE DE FAIRE, ET C'EST TOUTE SA RAISON D'ETRE. La
 * maquette calcule `k = total / list.length` puis `Math.round(n.images * k)`
 * (berlioz-projets.html l.905-906) : elle compte sur un ECHANTILLON de 20 items
 * et l'extrapole a 84. Elle le fait parce qu'elle n'a que 20 items pour un total
 * de 84. Nous avons la liste entiere - l'extrapolation n'est pas seulement
 * malhonnete ici, elle est SANS OBJET, et `k` y vaudrait exactement 1.
 *
 * C'est aussi pourquoi elle donne un troisieme compte par SOUSTRACTION
 * (`total - images - documents`) : toute nature inconnue y devient du « code »
 * sans que rien ne le dise. Ici chaque document est compte pour ce qu'il est, et
 * la somme des familles vaut le total - exigence tenue par un vecteur.
 *
 * Les familles a ZERO ne sont pas rendues : un « 0 images » affirme une absence
 * que personne n'a demandee, et c'est l'idiome de cette surface (les mentions
 * « ignores » et « tronquee » ne s'affichent pas non plus a zero).
 *
 * LEVIER `assets-compte-extrapole` : le compte repasse par l'echantillon de la
 * maquette. L'echantillon est la MOITIE de la liste et non un 20 fixe, et ce
 * choix est mesure : nos decors portent 5 et 7 documents, un seuil a 20 les
 * prendrait tous et le levier serait INERTE - vert des deux cotes, il aurait
 * mesure sa propre presence et non la propriete (meme piege que le candidat
 * jete de `barre-jauges-jamais-compactes`, uiSabotage.ts).
 *
 * @returns {{total:number, familles:{cle:string,titre:string,n:number}[]}}
 */
export function compterFamilles(assets, leviers = {}) {
  const liste = Array.isArray(assets) ? assets : [];
  const total = liste.length;

  const tally = (sous) => {
    const n = { images: 0, documents: 0, code: 0, autres: 0 };
    for (const a of sous) n[familleDe(a?.kind)] += 1;
    return n;
  };

  let n;
  if (leviers.compteExtrapole) {
    const echantillon = liste.slice(0, Math.max(1, Math.ceil(total / 2)));
    const brut = tally(echantillon);
    const k = echantillon.length ? total / echantillon.length : 0;
    n = {
      images: Math.round(brut.images * k),
      documents: Math.round(brut.documents * k),
      // La soustraction de la maquette, avec ce qu'elle emporte.
      code: total - Math.round(brut.images * k) - Math.round(brut.documents * k),
      autres: 0,
    };
  } else {
    n = tally(liste);
  }

  const familles = [
    ...FAMILLES_TIROIR.map((f) => ({ cle: f.cle, titre: f.titre, n: n[f.cle] })),
    { cle: "autres", titre: "autres", n: n.autres },
  ].filter((f) => f.n > 0);

  return { total, familles };
}

/**
 * LE RESUME DU TIROIR : « 84 · 212 Mo ».
 *
 * Les deux chiffres portent sur LA LISTE, et sur rien d'autre. Le moteur n'a
 * aucun total independant a leur opposer - `counts.assets` est derive de la
 * meme liste (aggregate.mjs l.881) - donc il n'y a pas deux nombres a tenir
 * d'accord, et il n'y en a pas non plus un qui saurait ce que la liste ignore.
 * C'est `assets_scan.tronque` qui porte cette part-la, et l'ecran le dit a cote
 * (regle du plafond qui se DIT, scan.mjs l.81-83).
 *
 * `bytes` manquant compte pour zero et non pour NaN : une seule entree sans
 * taille rendrait sinon le resume entier illisible, ce qui ferait disparaitre
 * une information juste a cause d'une autre qui manque.
 */
export function resumerAssets(assets) {
  const liste = Array.isArray(assets) ? assets : [];
  let octets = 0;
  for (const a of liste) {
    const b = Number(a?.bytes);
    if (Number.isFinite(b) && b > 0) octets += b;
  }
  return { nombre: liste.length, octets };
}

/**
 * OCTETS EN FRANCAIS, EN BASE 1024.
 *
 * La base n'est pas un gout : c'est celle que l'application emploie deja pour
 * dire une taille a l'utilisateur (`5 * 1024 * 1024` annonce « 5 Mo maximum »,
 * AgentSetup.tsx l.276-277). En choisir une autre ici ferait deux definitions du
 * mot « Mo » dans le meme produit.
 *
 * Ce formateur vit dans CE module et non dans lib/format.ts, pour deux raisons
 * mesurees : format.ts n'a aucun formateur de taille (ses 7 exports portent des
 * jetons, un cout, une duree et des dates), et c'est un `.ts` - donc impossible
 * a charger depuis ce `.mjs` sous node, ou ce module doit rester testable.
 */
export function formatOctets(n) {
  const o = Number(n);
  if (!Number.isFinite(o) || o < 0) return "0 o";
  if (o < 1024) return `${Math.round(o)} o`;
  const unites = ["Ko", "Mo", "Go", "To"];
  let v = o / 1024;
  let i = 0;
  while (v >= 1024 && i < unites.length - 1) {
    v /= 1024;
    i += 1;
  }
  // Une decimale sous 10, aucune au-dela : « 4,2 Mo » se lit, « 212,4 Mo » est
  // une precision que personne ne regarde.
  const arrondi = v < 10 ? Math.round(v * 10) / 10 : Math.round(v);
  return `${String(arrondi).replace(".", ",")} ${unites[i]}`;
}
