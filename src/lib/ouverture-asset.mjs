// OUVRIR UN ASSET DANS L'APPLICATION DU SYSTEME (ordre 2026-09-10-1435, revu
// par 2026-09-10-1908 apres la recette Windows).
//
// CE QUI A CHANGE, ET POURQUOI. Le premier jet demandait un chemin au moteur
// puis appelait `openPath` du plugin Tauri depuis l'ecran. Recette du 10/09 :
// « Not allowed to open path \\wsl.localhost\... » - la traduction marchait,
// c'est le SCOPE du plugin qui refusait. Et le corriger n'etait pas tenable :
// Tauri canonicalise le chemin avant de comparer (`\\?\UNC\...`, mesure du
// 10/09) alors que le chemin configure ne l'est pas, et son rattrapage ne
// couvre pas les prefixes UNC. Un scope statique ne sait pas non plus exprimer
// « les racines de projets », qui changent au gre de Matteo.
//
// C'est donc LE MOTEUR qui ouvre desormais, borne par `estAssetScanne`. Ce
// module ne fait plus qu'appeler le verbe et DIRE ce qui s'est passe.
//
// CE QUI N'A PAS CHANGE, et c'est le fond du sujet : UN ECHEC D'OUVERTURE SE
// DIT. Le defaut d'origine etait un `catch {}` vide qui rendait deux pannes
// simultanees indistinguables d'un succes.
//
// FALSIFICATION (regle 9) : sous `open-echec-silencieux`, l'echec redevient
// muet (on rend un succes). Le vecteur qui exige « l'echec est dit » DOIT rougir.

/**
 * @typedef {{ ok: boolean, lance?: boolean, chemin?: string, traduit?: boolean, raison?: string }} ReponseOuverture
 * @typedef {{ ouvert: boolean, message: string | null }} Resultat
 */

/**
 * @param {object} deps
 * @param {() => Promise<ReponseOuverture>} deps.demanderOuverture  appel de project.asset.open
 * @param {{ echecSilencieux?: boolean }} [leviers]
 * @returns {Promise<Resultat>}
 */
export async function ouvrirAsset({ demanderOuverture }, leviers = {}) {
  const muet = (message) =>
    leviers.echecSilencieux ? { ouvert: true, message: null } : { ouvert: false, message };

  let reponse;
  try {
    reponse = await demanderOuverture();
  } catch (e) {
    return muet(`Le moteur n'a pas repondu : ${bref(e)}`);
  }

  // Le moteur DIT quand il n'a pas su - chemin non traduisible, fichier
  // disparu, lancement impossible. Passer outre afficherait un succes sur une
  // ouverture qui n'a pas eu lieu, exactement comme avant.
  if (!reponse?.ok) return muet(raisonLisible(reponse?.raison));

  // `ok` sans `lance` : le moteur a valide le chemin mais n'a rien lance. On ne
  // le prend pas pour un succes - c'est la forme degeneree la plus facile a
  // laisser passer, un objet qui a l'air bon et ne porte pas l'acte.
  if (reponse.lance !== true) return muet("Le moteur n'a pas lance l'ouverture.");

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
