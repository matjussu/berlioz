// SCAN DU DOSSIER PROJET - "la page projet est le REFLET du dossier".
//
// L'ancien modele CURAIT les assets un par un (assets.jsonl + attache manuelle
// ou par un agent). Ce module les DECOUVRE : il marche la racine du projet, ne
// garde que les documents, et les REFERENCE en place. Zero copie, zero saisie.
// Un document ajoute au dossier apparait au prochain scan ; un document retire
// disparait. C'est ce que "reflet" veut dire.
//
// DEUX GARDES, et chacune porte son levier de falsification (regle 9) :
//
//  1. LES DOSSIERS TECHNIQUES SONT EXCLUS. Un `.git`, un `node_modules`, un
//     `dist` ne sont pas le travail : ce sont ses coulisses. Les inclure
//     noierait les vrais documents sous des milliers de fichiers generes, et
//     ferait fuir un `.md` de dependance comme s'il etait a nous. Exclusion par
//     nom EXACT (les non-point) OU par prefixe point (tout `.*`), a toute
//     profondeur. Levier `scan-entre-dossier-technique` : la garde saute, les
//     coulisses entrent.
//  2. SEULS LES DOCUMENTS PASSENT. Une liste blanche d'EXTENSIONS, pas une
//     liste noire : ce qu'on ne connait pas est ignore, jamais montre. Un
//     `.ts`, un `.rs`, un `.lock` n'est pas un document - le montrer ferait de
//     la page un explorateur de code, ce qu'elle n'est pas. Levier
//     `scan-laisse-passer-code` : la blanche est court-circuitee, le code
//     passe.
//
// PAS DE WATCH. Le scan tourne A LA DEMANDE (a l'ouverture du digest, au bouton
// rafraichir). Sa fraicheur ne tient donc pas par une surveillance permanente,
// elle tient par le fait que `buildDigest` re-scanne A CHAQUE appel : un fichier
// neuf est vu au prochain rendu. Cette fraicheur est FALSIFIEE par le levier
// existant `digest-stale-cache` (servir un digest en cache sans reconstruire) -
// sous lui, un fichier ajoute n'apparait pas. On ne fabrique pas un second
// levier pour la meme propriete (regle 9 : pas de sabotage artificiel).

import fs from "node:fs";
import path from "node:path";
import { sabotaged } from "../sabotage.mjs";

/**
 * Dossiers techniques exclus par nom EXACT (ceux qui ne commencent pas par un
 * point). Les dossiers en point (`.git`, `.next`, `.venv`, `.cache`, `.idea`,
 * `.vscode`...) sont exclus par la regle generale `.*`, sans avoir a les nommer
 * un par un - decision Matteo 27/08 relayee par Jarvis. Ne garder ici que les
 * non-point, ce qui evite qu'un `.svelte-kit` de demain oblige a editer la
 * liste.
 */
export const DOSSIERS_EXCLUS = new Set([
  "node_modules",
  "dist",
  "build",
  "target",
  "out",
  "coverage",
  "vendor",
  "bin",
  "obj",
  "__pycache__",
]);

/**
 * Types de DOCUMENTS gardes (liste blanche d'extensions, en minuscules, sans
 * point). Tout le reste - code, verrous, config - est IGNORE. Une liste blanche
 * et non noire : un type inconnu ne fuit jamais, il faut l'ajouter ici pour
 * qu'il apparaisse.
 */
export const TYPES_DOCUMENTS = new Set([
  "md",
  "txt",
  "pdf",
  "docx",
  "pptx",
  "xlsx",
  "csv",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "svg",
]);

// Borne DURE du scan. Un arbre pathologique (des milliers de documents) ne doit
// pas faire exploser la memoire ni le temps de rendu. On ne tronque pas en
// silence : `tronque` le dit, et l'ecran affiche le nombre reel (regle 11, pas
// de plafond muet).
const MAX_FICHIERS = 2000;

/** Un sous-dossier est-il exclu du parcours ? */
function dossierExclu(nom) {
  // LEVIER scan-entre-dossier-technique : la garde saute. Les coulisses (`.git`,
  // `node_modules`...) sont alors marchees, et un document qui y vit fuit dans la
  // page comme s'il etait un livrable du projet.
  if (sabotaged("scan-entre-dossier-technique")) return false;
  return nom.startsWith(".") || DOSSIERS_EXCLUS.has(nom);
}

/** Une extension est-elle celle d'un document garde ? */
function estDocument(ext) {
  // LEVIER scan-laisse-passer-code : la liste blanche est court-circuitee. Un
  // `.ts`, un `.rs`, un `.json` passe alors pour un document - la page devient un
  // explorateur de code, exactement ce que la garde interdit.
  if (sabotaged("scan-laisse-passer-code")) return true;
  return TYPES_DOCUMENTS.has(ext);
}

/**
 * Parcours en profondeur de `base`, deterministe (entrees triees a chaque
 * niveau). Rend chaque FICHIER rencontre sous les dossiers non exclus.
 *
 * Les liens symboliques ne sont PAS suivis : `Dirent.isDirectory()` et
 * `isFile()` sont faux pour un lien, donc un lien - dossier comme fichier - est
 * ignore. C'est volontaire : suivre les liens de dossier rouvrirait la porte aux
 * boucles infinies et au scan hors racine. On perd un document lie ; on ne perd
 * jamais le controle du parcours.
 */
function* marcher(base) {
  const pile = [base];
  while (pile.length) {
    const dir = pile.pop();
    let entrees;
    try {
      entrees = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      // Dossier illisible (droits, disparu entre deux lectures) : on le saute,
      // on ne casse pas le scan de tout le projet pour un dossier.
      continue;
    }
    entrees.sort((a, b) => a.name.localeCompare(b.name));
    // Empile les dossiers en ordre INVERSE pour que `pop` (LIFO) les visite en
    // ordre croissant - le tri final par chemin garantit de toute facon le
    // determinisme du resultat, mais un parcours ordonne rend la borne
    // `MAX_FICHIERS` reproductible (on tronque toujours les memes).
    const sousDossiers = [];
    for (const e of entrees) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!dossierExclu(e.name)) sousDossiers.push(abs);
      } else if (e.isFile()) {
        yield { path: abs, name: e.name };
      }
    }
    for (let i = sousDossiers.length - 1; i >= 0; i--) pile.push(sousDossiers[i]);
  }
}

/**
 * SCANNE une racine et rend les documents references en place.
 *
 * @param {string|null} racine chemin ABSOLU (deja developpe : voir
 *        model.racineProjet). Un chemin relatif ou en tilde n'est pas developpe
 *        ici - c'est la frontiere de l'appelant.
 * @returns {{racine:string|null, disponible:boolean, assets:{path,kind,bytes,mtime}[],
 *            ignores:number, tronque:boolean}}
 *   - disponible=false quand la racine est absente, vide ou n'est pas un dossier :
 *     l'ecran dit alors "aucun dossier a refleter", il n'affiche pas une grille
 *     vide qui ressemblerait a un projet sans documents.
 *   - ignores : nombre de fichiers ecartes par la liste blanche (mesure, pas
 *     estimation) - de quoi dire "42 fichiers non-documents ignores".
 *   - tronque : la borne MAX_FICHIERS a ete atteinte, des documents ne sont pas
 *     listes. Dit, jamais tu.
 */
export function scanAssets(racine, { max = MAX_FICHIERS } = {}) {
  if (!racine || !fs.existsSync(racine) || !fs.statSync(racine).isDirectory()) {
    return { racine: racine ?? null, disponible: false, assets: [], ignores: 0, tronque: false };
  }
  const assets = [];
  let ignores = 0;
  let tronque = false;
  for (const f of marcher(racine)) {
    const ext = path.extname(f.name).slice(1).toLowerCase();
    if (!estDocument(ext)) {
      ignores++;
      continue;
    }
    if (assets.length >= max) {
      tronque = true;
      continue;
    }
    let st;
    try {
      st = fs.statSync(f.path);
    } catch {
      continue; // disparu entre la liste et le stat : on ne l'invente pas
    }
    assets.push({
      path: f.path,
      kind: ext,
      bytes: st.size,
      mtime: st.mtime.toISOString(),
    });
  }
  assets.sort((a, b) => a.path.localeCompare(b.path));
  return { racine, disponible: true, assets, ignores, tronque };
}

/**
 * `cible` FERAIT-ELLE PARTIE DU SCAN de `racine` ? Predicat de LISTE BLANCHE
 * pour l'apercu, sans re-marcher l'arbre.
 *
 * L'apercu monte une vignette PAR asset : re-scanner l'arbre entier a chaque
 * vignette serait N parcours par rendu. Ce predicat verifie l'APPARTENANCE
 * directement, et il est EQUIVALENT a "scanAssets(racine).assets contient
 * cible" : sous la racine, aucun segment de dossier exclu entre les deux, une
 * extension de document, un vrai fichier. Ce n'est donc PAS un garde par prefixe
 * (celui que preview.mjs met en garde) : c'est exactement la regle du scan,
 * appliquee point par point.
 *
 * Il HONORE les memes leviers (scan-laisse-passer-code, scan-entre-dossier-
 * technique via estDocument/dossierExclu) : si le scan laisse fuir, l'apercu
 * laisse fuir de la meme facon - jamais un decalage entre ce qui est liste et ce
 * qui est previsualisable.
 *
 * REFUSE les liens symboliques (lstat : un lien n'est pas un fichier), comme le
 * scan : un lien sous la racine pourrait pointer un fichier hors racine, et le
 * previsualiser lirait ce fichier-la.
 */
/**
 * `cible` est-elle a un EMPLACEMENT que le scan surfacerait ? Regles de CHEMIN
 * seules, sans toucher le disque : sous la racine, aucun segment de dossier
 * exclu, une extension de document. Ne dit RIEN de l'existence du fichier -
 * c'est voulu : l'apercu s'en sert pour distinguer "ce chemin n'a jamais ete un
 * asset" (refus) de "c'etait un asset, il a disparu depuis" (introuvable, pas
 * refus).
 */
export function cheminScannable(racine, cible) {
  if (!racine) return false;
  const abs = path.resolve(String(cible ?? ""));
  const rel = path.relative(racine, abs);
  // hors racine, ou la racine elle-meme (un dossier n'est pas un asset)
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) return false;
  const segments = rel.split(path.sep);
  // tous les dossiers TRAVERSES (segments sauf le dernier, qui est le fichier)
  for (let i = 0; i < segments.length - 1; i++) {
    if (dossierExclu(segments[i])) return false;
  }
  return estDocument(path.extname(abs).slice(1).toLowerCase());
}

/**
 * `cible` EST-elle actuellement un asset scanne : bon emplacement ET vrai
 * fichier (pas un lien symbolique, qui pourrait pointer hors racine ; pas un
 * dossier ; pas disparu). Equivalent a "scanAssets(racine).assets la contient".
 * lstat : un lien symbolique n'est pas un fichier -> refuse, comme le scan.
 */
export function estAssetScanne(racine, cible) {
  if (!cheminScannable(racine, cible)) return false;
  try {
    return fs.lstatSync(path.resolve(String(cible ?? ""))).isFile();
  } catch {
    return false;
  }
}

/**
 * LE LOGO DU PROJET, cherche PARMI LES FICHIERS SCANNES (et non plus dans un
 * magasin cure). Meme heuristique qu'avant : une image dont le nom evoque un
 * logo. Rend le chemin, ou null s'il n'y en a pas - la carte tombe alors sur son
 * illustration generee.
 *
 * On reutilise le scan complet plutot qu'un parcours a part : une seule regle
 * d'exclusion, une seule liste blanche, donc aucune divergence possible entre
 * "ce qui est un asset" et "ce qui peut etre un logo".
 */
export function chercherLogo(racine) {
  const image = /^(png|jpg|jpeg|webp|gif|svg)$/;
  const nomme = /logo|marque|icone/i;
  const { assets } = scanAssets(racine);
  const trouve = assets.find((a) => image.test(a.kind) && nomme.test(path.basename(a.path)));
  return trouve ? trouve.path : null;
}
