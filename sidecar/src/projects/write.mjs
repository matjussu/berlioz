// ECRITURE PLEIN-TEXTE D'UN ASSET (lot 2a). Le pendant ecrivain de readAsset :
// meme garde de liste blanche, meme resolution de racine. ADDITIF - readAsset,
// previewAsset et le scan ne sont pas touches.
//
// TROIS proprietes, chacune avec son levier de falsification (regle 9) :
//
//  1. GARDE DE LISTE BLANCHE. On n'ecrit QUE ce que le scan surface
//     (estAssetScanne : sous la racine, hors dossier technique, une extension de
//     document, un vrai fichier - pas un lien). C'est EXACTEMENT la garde de
//     readAsset. Levier `asset-write-unguarded` (miroir de asset-read-unguarded) :
//     la garde saute, un chemin hors liste blanche devient inscriptible -> doit rougir.
//     En plus : restriction aux types EDITABLES (md/txt). Editer un binaire, un pdf
//     ou une image n'a pas de sens et corromprait le fichier.
//
//  2. CONFLIT PAR EMPREINTE. `baseHash` est OBLIGATOIRE (un appel sans base est un
//     bug front : on refuse plutot que d'ecrire sans verifier). Avant d'ecrire, on
//     relit le disque et on compare son empreinte a `baseHash`. Different = un autre
//     ecrivain est passe entre la lecture de Matteo et sa sauvegarde : on N'ECRIT PAS,
//     on rend le contenu du disque pour que l'ecran propose un choix.
//     FENETRE TOCTOU ASSUMEE (regle 13, pas de fausse garantie) : entre le readFileSync
//     de verif et le renameSync final il y a le writeFileSync(tmp) ; une ecriture
//     externe DANS cette fenetre est ecrasee sans conflit detecte, et le watcher la
//     relira APRES le rename (debounce 300 ms) : il verra le contenu de Berlioz et
//     l'etiquettera "berlioz". Cette ecriture externe est donc perdue ET non signalee -
//     une perte silencieuse, de quelques millisecondes de fenetre, ASSUMEE (FS sans
//     verrou). On NE re-verifie PAS juste avant le rename : ca ne FERMERAIT pas la
//     fenetre, ca la deplacerait (entre la re-verif et le rename) - la fermer demande
//     un verrou, hors scope. Hors de cette fenetre, un vrai conflit est bien detecte.
//
//  3. ECRITURE ATOMIQUE temp+rename. On ecrit un fichier temporaire `.`-prefixe
//     DANS LE MEME DOSSIER (donc meme systeme de fichiers : le rename est atomique)
//     puis on rename sur la cible. Une interruption entre les deux laisse la cible
//     INTACTE (seul un orphelin temp demeure). Le temp est `.`-prefixe : le scan
//     l'exclut (`.*`) et le watcher le filtre. Levier `write-throw-before-rename` :
//     throw APRES le temp, AVANT le rename -> la cible doit rester intacte (si
//     quelqu'un ecrivait la cible en direct, elle serait corrompue -> rougit).
import fs from "node:fs";
import path from "node:path";
import { readProject, racineProjet } from "./model.mjs";
import { estAssetScanne } from "./scan.mjs";
import { empreinte } from "./empreinte.mjs";
import { sabotaged } from "../sabotage.mjs";

const TYPES_EDITABLES = new Set(["md", "txt"]);

/**
 * @returns {{ok:true, hash:string} | {ok:false, conflict:true, current:string, hash:string}}
 *   throw si la garde refuse (chemin hors liste blanche, type non editable, texte manquant).
 */
export function writeAsset(workspaceDir, slug, target, text, baseHash) {
  const racine = racineProjet(readProject(workspaceDir, slug));
  const abs = path.resolve(String(target ?? ""));

  // GARDE 1 : liste blanche du scan (identique a readAsset). Rougit sous asset-write-unguarded.
  if (!estAssetScanne(racine, abs) && !sabotaged("asset-write-unguarded")) {
    throw new Error("ecriture refusee : ce chemin n'est pas un asset de ce projet");
  }
  const kind = path.extname(abs).replace(".", "").toLowerCase();
  if (!TYPES_EDITABLES.has(kind)) {
    throw new Error(`ecriture refusee : type non editable (${kind})`);
  }
  if (typeof text !== "string") {
    throw new Error("ecriture refusee : texte manquant");
  }
  // baseHash OBLIGATOIRE : sans base, on ne peut PAS detecter un conflit, et ecrire
  // quand meme ecraserait en aveugle. Un appel sans base est un bug front - on refuse.
  if (typeof baseHash !== "string" || baseHash.length === 0) {
    throw new Error("ecriture refusee : empreinte de base manquante");
  }

  // GARDE 2 : conflit. estAssetScanne a garanti un vrai fichier -> readFileSync ok.
  const current = fs.readFileSync(abs);
  const currentHash = empreinte(current);
  if (baseHash !== currentHash) {
    return { ok: false, conflict: true, current: current.toString("utf8"), hash: currentHash };
  }

  // GARDE 3 : ecriture atomique temp+rename.
  const dir = path.dirname(abs);
  const tmp = path.join(dir, "." + path.basename(abs) + ".tmp-" + process.pid + "-" + Date.now());
  const buf = Buffer.from(text, "utf8");
  fs.writeFileSync(tmp, buf);
  if (sabotaged("write-throw-before-rename")) {
    // Falsif regle 9 : interruption entre le temp et le rename. La cible doit
    // rester intacte. On NE nettoie PAS le temp ici : le test verifie justement
    // que la cible n'a pas bouge, l'orphelin temp est le residu attendu.
    throw new Error("[falsif write-throw-before-rename] interruption simulee entre temp et rename");
  }
  fs.renameSync(tmp, abs);
  return { ok: true, hash: empreinte(buf) };
}
