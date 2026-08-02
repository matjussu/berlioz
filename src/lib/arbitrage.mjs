// CE QU'UN ECRAN A LE DROIT DE DIRE D'UN ARBITRAGE - source unique, comme
// `status-agent.mjs` pour les etats d'agent et `etat-ordre.mjs` pour les ordres.
//
// POURQUOI CE FICHIER EXISTE AVANT MEME D'AVOIR DEUX CONSOMMATEURS. Le motif a
// deja ete paye trois fois : un predicat REDIT a chaque endroit se corrige a un
// endroit, et rien ne signale les autres. Le tableau de bord du bureau a annonce
// « 2 ouvertes » quand le telephone annoncait « 1 ouverte » sur les memes
// donnees, pendant douze heures, parce que le predicat vivait deux fois.
//
// Ici l'enjeu est plus dur que l'accord entre deux ecrans : c'est **la
// promesse du chantier**. L'accueil est la surface qui n'a pas le droit d'avoir
// de trous ; si chaque surface decide elle-meme de ce qu'elle montre, l'une
// d'elles finira par filtrer, et un arbitrage disparaitra sur celle que Matteo
// a en poche.
//
// PUR ET SANS DEPENDANCE : ce module est importe par le bundle du poste ET
// servi tel quel au telephone. Servir le fichier PHYSIQUE unique - et non une
// copie - est ce qui rend le desaccord impossible par construction plutot que
// par vigilance.

/** Le statut d'un arbitrage qui attend encore une reponse. */
export const EN_ATTENTE = "en-attente";

/** @param {{statut?: string}} a */
export function estEnAttente(a) {
  return a?.statut === EN_ATTENTE;
}

/**
 * LA PROJECTION DE L'ACCUEIL, et elle ne filtre sur RIEN d'autre que le statut.
 *
 * Aucun filtre de rattachement, aucun filtre d'agent connu : c'est toute la
 * difference avec le planning et la page projet, qui filtrent et peuvent donc
 * manquer des choses par construction. Ils en ont le droit **parce que
 * celle-ci ne l'a pas**.
 *
 * Le tri est par date de creation, du plus ancien au plus recent : ce qui
 * attend depuis le plus longtemps se lit en premier. Aucun classement par
 * « bloquant » ici - un arbitrage bloquant ne vaut pas plus qu'un autre pour
 * Matteo, il bloque seulement l'agent, et ce tri-la appartient au planning.
 *
 * @param {Array<object>|null|undefined} liste
 */
export function enAttente(liste) {
  if (!Array.isArray(liste)) return [];
  return liste
    .filter(estEnAttente)
    .sort((a, b) => String(a?.cree_le ?? "").localeCompare(String(b?.cree_le ?? "")));
}

/**
 * CE QUE LES DEUX SURFACES DISENT DU RATTACHEMENT, et elles doivent le dire
 * pareil.
 *
 * Un arbitrage sans projet s'affiche SANS PROJET. Ni deduit, ni masque, ni
 * rendu par un tiret qui se lit comme une donnee manquante. « Sans projet » est
 * un fait sur l'objet - l'agent ne savait pas encore sur quoi il travaillait -
 * et c'est le cas NORMAL au debut, pas une anomalie a signaler en rouge.
 *
 * @param {{projet?: string|null, ordre?: string|null}} a
 * @returns {string}
 */
export function libelleRattachement(a) {
  const projet = a?.projet ?? null;
  const ordre = a?.ordre ?? null;
  if (projet && ordre) return `${projet} · ordre ${ordre}`;
  if (projet) return projet;
  if (ordre) return `Sans projet · ordre ${ordre}`;
  return "Sans projet";
}

/**
 * LE COMPTE QUI NE PEUT PAS MENTIR, cote ecran.
 *
 * Rendu par la MEME fonction que la liste affichee, et c'est la seule forme qui
 * prouve quelque chose : un compte calcule a part pourrait rester juste pendant
 * que la liste, elle, perd une ligne. Le vecteur compare ce nombre a celui que
 * le magasin a enregistre, deux sources qui n'ont rien en commun.
 *
 * @param {Array<object>|null|undefined} liste
 */
export function compteEnAttente(liste) {
  return enAttente(liste).length;
}

/**
 * LE VIDE DOIT DIRE LEQUEL IL EST - trois etats, jamais deux.
 *
 * `mesure` porte le fait qu'on a REGARDE. Sans lui, « aucun arbitrage en
 * attente » et « je n'ai pas su lire le magasin » se rendent pareil, et c'est
 * le defaut qui a coute la matinee du 31/07 : un ecran vide qu'on lit comme une
 * bonne nouvelle alors qu'il est un aveu.
 *
 * @param {Array<object>|null|undefined} liste
 * @param {boolean} mesure vrai ssi la source a REELLEMENT ete lue
 * @returns {{genre: "plein"|"vide"|"non-mesure", items: Array<object>, phrase: string}}
 */
export function lectureArbitrages(liste, mesure) {
  if (!mesure)
    return {
      genre: "non-mesure",
      items: [],
      phrase:
        "Les arbitrages n'ont pas pu être lus. Cet écran ne dit pas qu'il n'y en a pas, il dit qu'il n'a pas regardé.",
    };
  const items = enAttente(liste);
  if (items.length === 0)
    return {
      genre: "vide",
      items,
      phrase: "Aucun arbitrage en attente. Mesuré : le magasin a été lu, il est vide.",
    };
  return { genre: "plein", items, phrase: "" };
}
