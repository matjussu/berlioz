// QUELLE VERSION JE SERS - releve par Berlioz, sur son propre arbre, a son
// propre demarrage.
//
// C'est un GARDE, pas une trace : il repond a CE QUE JE SERS, depuis le
// processus qui sert, pour le voir tout de suite. Berlioz peut avoir ete lance
// a la main ; afficher une version relevee ailleurs, au moment d'un lancement
// qui n'est pas celui qui tourne, reviendrait a rendre un etat qui survit a
// l'evenement qu'il decrit.
//
// (Ce module contrastait autrefois sa mission avec celle de la sentinelle, qui
// enregistrait ce qu'elle lancait ; la sentinelle a ete retiree le 29/08.)
//
// SANS LE BINAIRE GIT, on lit les fichiers directement. Un
// `execSync` a chaque demarrage pour un libelle d'ecran reste un cout et un
// mode d'echec de plus.

import fs from "node:fs";
import path from "node:path";

/** La limite, transportee AVEC la valeur, parce qu'un champ qui ne dit pas sa
 *  portee se lit comme une certitude. */
export const PORTEE =
  "commit d'origine, pas l'etat exact du code : les modifications non commitees ne sont pas vues";

/**
 * Branche et commit court de l'arbre `racine`, ou `null` si la lecture echoue.
 *
 * `null` se lit « je n'ai pas su lire », jamais « il n'y a rien » : l'ecran doit
 * distinguer les deux, comme partout ailleurs dans ce produit.
 */
export function versionArbre(racine) {
  try {
    const git = path.join(racine, ".git");
    const head = fs.readFileSync(path.join(git, "HEAD"), "utf8").trim();
    if (!head.startsWith("ref: "))
      return { branche: null, sha: head.slice(0, 7), detache: true, portee: PORTEE };
    const ref = head.slice(5).trim();
    let sha = null;
    const direct = path.join(git, ref);
    if (fs.existsSync(direct)) {
      sha = fs.readFileSync(direct, "utf8").trim();
    } else {
      // Reference EMPAQUETEE : une branche qui n'a pas bouge depuis un `gc`
      // n'a pas de fichier a elle. L'oublier rendrait `null` sur un depot
      // parfaitement lisible, et ce null se lirait comme une panne.
      const ligne = fs
        .readFileSync(path.join(git, "packed-refs"), "utf8")
        .split("\n")
        .find((l) => l.endsWith(` ${ref}`));
      sha = ligne ? ligne.split(" ")[0] : null;
    }
    if (!sha) return null;
    return {
      branche: ref.replace(/^refs\/heads\//, ""),
      sha: sha.slice(0, 7),
      detache: false,
      portee: PORTEE,
    };
  } catch {
    return null;
  }
}

/**
 * CE QUE L'ECRAN AFFICHE, en une chaine courte.
 *
 * Ici plutot que dans la coquille, pour la meme raison que les autres contrats
 * partages : le jour ou le bureau l'affichera aussi, les deux surfaces diront
 * la meme chose sans que personne ait a s'en souvenir.
 */
export function libelleVersion(v) {
  if (!v) return "version non lue";
  if (v.detache) return `détaché · ${v.sha}`;
  return `${v.branche} · ${v.sha}`;
}
