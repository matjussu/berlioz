// OUVRIR UN ASSET DANS L'APPLICATION DU SYSTEME (ordre 2026-09-10-1435).
//
// Logique PURE, sortie du composant pour etre mesurable sous node : la carte
// d'asset se contente de lui passer deux fonctions (demander le chemin au
// moteur, l'ouvrir cote hote) et d'afficher ce qu'elle rend.
//
// CE QU'ON REPARE, ET POURQUOI CA A PU VIVRE SI LONGTEMPS.
// L'ancien geste etait `openPath(asset.path)` enveloppe dans un `catch {}` vide
// (AssetCard.tsx, chantier reflet-du-dossier). Il echouait de DEUX facons a la
// fois, mesure du 10/09/2026 :
//   1. la commande open_path n'etait pas accordee (capabilities/default.json ne
//      declarait que `opener:default`, qui ne la contient pas) ;
//   2. le chemin etait un chemin POSIX de WSL, qu'openPath resout cote Windows
//      en C:\home\... - inexistant, donc son metadata() rendait Err.
// Deux pannes, zero message : le clic ne faisait rien et personne ne pouvait le
// savoir. La lecon tient en une ligne, et c'est elle qu'on code ici : UN ECHEC
// D'OUVERTURE SE DIT. Le `catch` qui avale est le defaut, pas la prudence.
//
// FALSIFICATION (regle 9) : sous `open-echec-silencieux`, l'echec redevient muet
// (on rend un succes). Le vecteur qui exige "l'echec est dit" DOIT rougir.

/**
 * @typedef {{ ok: boolean, chemin?: string, traduit?: boolean, raison?: string }} ReponseChemin
 * @typedef {{ ouvert: boolean, message: string | null }} Resultat
 */

/**
 * @param {object} deps
 * @param {() => Promise<ReponseChemin>} deps.demanderChemin  appel de project.asset.open
 * @param {(chemin: string) => Promise<void>} deps.ouvrirChemin  openPath cote hote
 * @param {{ echecSilencieux?: boolean }} [leviers]
 * @returns {Promise<Resultat>}
 */
export async function ouvrirAsset({ demanderChemin, ouvrirChemin }, leviers = {}) {
  const muet = (message) =>
    leviers.echecSilencieux ? { ouvert: true, message: null } : { ouvert: false, message };

  let reponse;
  try {
    reponse = await demanderChemin();
  } catch (e) {
    return muet(`Le moteur n'a pas repondu : ${bref(e)}`);
  }

  // Le moteur DIT quand il n'a pas su traduire le chemin. Passer outre
  // rendrait a l'hote un chemin qui n'ouvre rien, exactement comme avant.
  if (!reponse?.ok) {
    return muet(raisonLisible(reponse?.raison));
  }
  if (typeof reponse.chemin !== "string" || reponse.chemin === "") {
    return muet("Le moteur n'a pas rendu de chemin a ouvrir.");
  }

  try {
    await ouvrirChemin(reponse.chemin);
  } catch (e) {
    // C'EST ICI que se jouait le silence. Sans permission `opener:allow-open-path`,
    // c'est cette branche qui est prise : le message le dit au lieu de rien faire.
    return muet(`L'application du systeme n'a pas ouvert le fichier : ${bref(e)}`);
  }
  return { ouvert: true, message: null };
}

const bref = (e) => String(e?.message ?? e ?? "cause inconnue").slice(0, 120);

/** Un refus du moteur reste lisible meme s'il ne dit pas pourquoi : une raison
 *  vide ne doit pas produire un message vide, qui se lirait comme un succes. */
function raisonLisible(raison) {
  const r = typeof raison === "string" ? raison.trim() : "";
  return r === "" ? "Le fichier n'a pas pu etre ouvert." : majuscule(r) + ".";
}

const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1);
