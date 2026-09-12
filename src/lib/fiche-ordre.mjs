// LA FICHE D'UN ORDRE OUVERTE : on garde son IDENTIFIANT, jamais une copie.
//
// LE DEFAUT QUE CE MODULE FERME (lot 3b, mesure du 12/09). `RosterWindow.tsx`
// tenait la fiche ouverte dans un `useState<OrderView>` : un objet COPIE au
// moment du clic et jamais re-derive. L'ordre pouvait etre clos, debloque ou
// livre pendant que la fiche etait ouverte, elle continuait d'afficher l'etat
// d'avant - et le pied proposait "Marquer clos" sur un ordre deja clos.
//
// Le meme ecran etait a MOITIE frais, ce qui est pire qu'entierement perime :
// l'aval etait bien filtre sur la liste du moment, mais a travers les
// `aval_ids` de la COPIE. Une chronologie perimee a cote d'une liste fraiche,
// sans que rien ne dise laquelle des deux croire.
//
// LE PATRON VIENT DU TELEPHONE, qui a ferme ce defaut avant nous :
// `sidecar/src/mobile/public/index.html` garde `ordreOuvert` (un identifiant),
// retrouve l'ordre dans la liste fraiche a chaque rendu, et ferme la fiche
// quand il n'y est plus. Son vecteur nomme d'ailleurs le bureau comme le
// porteur du defaut (`verify/mobile-fiche-ordre.verif.mjs`, garanties D et E).
//
// CE QUE CE MODULE NE PROMET PAS. Il rend l'ordre tel qu'il est DANS LA LISTE
// QU'ON LUI PASSE. Au bureau cette liste se relit sur un EVENEMENT moteur
// (`project.changed`, `approval.decided`, `approval.requested`, et apres un
// clore ou un rouvrir) et JAMAIS par sondage : il n'y a pas de tick. Degeler la
// fiche supprime la peremption de la COPIE, pas la cadence des evenements.
// Promettre "frais a chaque tick" serait reprendre le vocabulaire du vecteur
// mobile pour un mecanisme qui n'est pas le meme.
//
// PUR ET FALSIFIABLE hors navigateur. Le levier regle 9 est INJECTE, jamais lu
// ici (meme patron que `colonnes-planning.mjs` et `trafic-fil.mjs`) : le
// composant passe la copie quand `uiSabotaged` est actif, le vecteur node passe
// la copie directement.

/**
 * L'ordre a rendre dans la fiche, depuis la liste DU MOMENT.
 *
 * @param ordres  OrderView[] - la liste fraiche (state.ordres)
 * @param id      string|null - l'identifiant de la fiche ouverte
 * @param leviers { ficheFigeeALOuverture } (regle 9) - quand une copie est
 *   passee, elle est rendue TELLE QUELLE : c'est exactement le comportement
 *   d'avant le lot 3b, et le vecteur qui exige la fraicheur doit rougir.
 * @returns l'ordre frais, ou `null` si aucune fiche n'est ouverte / si
 *   l'identifiant ne resout plus.
 */
export function ficheDeLaListe(ordres, id, { ficheFigeeALOuverture = null } = {}) {
  if (ficheFigeeALOuverture) return ficheFigeeALOuverture;
  if (!id) return null;
  const liste = Array.isArray(ordres) ? ordres : [];
  // `?? null` et pas `undefined` : l'appelant rend `{fiche && ...}`, et un
  // `undefined` s'y comporterait pareil - mais le contrat de ce module dit
  // "pas de fiche", et ca s'ecrit `null`.
  return liste.find((o) => o?.order_id === id) ?? null;
}

/**
 * LES ORDRES EN AVAL de la fiche, derives de la fiche FRAICHE.
 *
 * Cette fonction existe pour une raison precise : avant le lot 3b, l'aval etait
 * filtre sur `state.ordres` (frais) mais avec les `aval_ids` de la copie
 * (perimee). Un aval ajoute pendant que la fiche etait ouverte n'apparaissait
 * donc jamais, alors que la liste qui le contenait etait bien a jour.
 *
 * @param ordres OrderView[] - la liste fraiche
 * @param fiche  l'ordre frais rendu par `ficheDeLaListe` (ou null)
 */
export function avalDeLaFiche(ordres, fiche) {
  if (!fiche) return [];
  const ids = Array.isArray(fiche.aval_ids) ? fiche.aval_ids : [];
  if (ids.length === 0) return [];
  const liste = Array.isArray(ordres) ? ordres : [];
  return liste.filter((o) => ids.includes(o?.order_id));
}
