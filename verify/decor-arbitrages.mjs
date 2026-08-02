// DECOR PARTAGE DES ARBITRAGES (lot 2 du chantier 4.0, 02/08).
//
// Deux consommateurs : le vecteur d'interactions (`arbitrages-accueil.verif.mjs`)
// et la regression visuelle (`visual.spec.mjs` / `visual-mobile.spec.mjs`). Un
// seul decor pour les deux, comme pour le tableau de bord : deux decors jumeaux
// divergeraient, et la baseline finirait par montrer un ecran que le vecteur ne
// mesure plus.
//
// IL EMPRUNTE LE MAGASIN DU PRODUIT, jamais une arborescence inventee. Un test
// qui ecrit lui-meme le format qu'il croit juste teste son auteur - c'est arrive
// deux fois la nuit du 31/07, sur les ordres puis sur les journaux d'activite.
//
// LE CAS DUR EST LE PREMIER, et c'est tout l'objet du lot : un arbitrage SANS
// PROJET, SANS ORDRE, d'un agent que l'espace de travail ne connait pas. Un
// arbitrage pose par un agent bien range ne prouverait rien - il montrerait que
// le mecanisme SERT, pas qu'il TIENT.

import path from "node:path";

/** Ce que le decor pose, en LITTERAL. Le vecteur compare a ces nombres et a ces
 *  identifiants, jamais au resultat du predicat qu'il est cense juger : sinon
 *  il verifierait que le produit est d'accord avec lui-meme. */
export const ATTENDU = {
  enAttente: 2,
  // Ceux qui doivent etre VISIBLES, et le premier est le cas dur.
  visibles: ["Faut-il un magasin hors projet", "Quelle librairie de graphes"],
  // Pose et deja repondu : il ne doit PAS apparaitre sur l'accueil, qui montre
  // ce qui ATTEND. Sans lui, « l'accueil montre les arbitrages » serait vrai
  // meme d'un ecran qui les montre tous, repondus compris.
  absent: "Question deja tranchee",
  // Le rattachement, tel que les deux surfaces doivent le dire.
  sansProjet: "Sans projet",
  agentInconnu: "questionneur-du-telephone",
};

/**
 * Garnit le magasin d'un espace de travail jetable.
 *
 * @param {string} WS espace de travail
 * @param {new (opts: object) => object} MagasinArbitrages la classe DU PRODUIT
 * @param {() => number} [horloge] epoque epinglee, pour des captures stables
 */
export function garnir(WS, MagasinArbitrages, horloge) {
  const magasin = new MagasinArbitrages({
    dir: path.join(WS, "services", "decisions"),
    ...(horloge ? { now: horloge } : {}),
  });

  // 1. LE CAS DUR. Ni projet, ni ordre, et un agent dont l'espace de travail
  //    n'a jamais entendu parler - exactement celui que Matteo allume depuis
  //    son telephone.
  magasin.poser({
    agent: ATTENDU.agentInconnu,
    question: "Faut-il un magasin hors projet pour les arbitrages ?",
    recommandation: "Oui : un agent sans projet n'a nulle part ou ecrire.",
    contexte: "Allume depuis le telephone, aucun ordre recu.",
    bloquant: true,
  });

  // 2. LE TEMOIN POSITIF. Rattache, lui. Il doit survivre a tout : c'est lui
  //    qui distingue « on a filtre l'orphelin » de « l'ecran ne rend rien ».
  magasin.poser({
    agent: "intendant",
    question: "Quelle librairie de graphes pour le tableau de bord ?",
    recommandation: "Aucune : trois traits de SVG suffisent ici.",
    projet: "berlioz",
  });

  // 3. DEJA REPONDU. L'accueil montre ce qui ATTEND, donc celui-ci n'y est pas.
  const tranche = magasin.poser({
    agent: "intendant",
    question: "Question deja tranchee : garde-t-on le nom « arbitrage » ?",
    recommandation: "Oui, « approbation » est deja pris.",
    projet: "berlioz",
  });
  magasin.repondre({ id: tranche.id, reponse: "Oui.", par: "matteo" });

  return magasin;
}
