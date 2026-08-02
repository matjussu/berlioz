// QUELLE VERSION JE SERS - releve par Berlioz, sur son propre arbre, a son
// propre demarrage.
//
// LA QUESTION EST DIFFERENTE DE CELLE DE LA SENTINELLE, et c'est pour ca que
// les deux existent :
//
//   - la sentinelle enregistre CE QU'ELLE A LANCE, au moment ou elle le lance.
//     C'est une trace, elle sert a attribuer un relevement apres coup.
//   - ce module repond a CE QUE JE SERS, depuis le processus qui sert. C'est un
//     garde, il sert a voir tout de suite.
//
// La seconde est la seule honnete pour un affichage : Berlioz peut avoir ete
// lance a la main, auquel cas le releve de la sentinelle decrit un lancement
// qui n'est pas celui qui tourne. Afficher sa valeur reviendrait a rendre un
// etat qui survit a l'evenement qu'il decrit.
//
// LA REDONDANCE AVEC `sentinelle/sentinel.mjs` EST VOULUE, pas une negligence.
// La sentinelle n'importe RIEN de Berlioz - c'est la premiere ligne de sa
// charte, et le motif tient : une dependance partagee serait un point de
// defaillance commun, un module casse emporterait Berlioz ET son sauveur.
// Recopier vingt lignes est le prix de cette independance, et il est plus bas
// que celui d'un sauveur qui tombe avec ce qu'il surveille.
//
// SANS LE BINAIRE GIT, meme motif que la-bas : on lit les fichiers. Ici la
// raison est moins vitale - Berlioz n'est pas le survivant - mais un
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
