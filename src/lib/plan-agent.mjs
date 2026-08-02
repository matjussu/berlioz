// CE QU'UN ECRAN A LE DROIT DE DIRE DU PLAN D'UN AGENT - source unique,
// comme `etat-ordre.mjs` et `status-agent.mjs`.
//
// LE PROBLEME QUE CE MODULE RESOUT, ET IL EST DE LANGAGE AVANT D'ETRE DE CODE.
//
// Le plan (les appels `TodoWrite` de l'agent) n'a AUCUNE persistance : il vit
// dans une `Map` en memoire du superviseur, il est remis a zero au demarrage
// d'un agent (`MESURES_DE_SESSION`), et il disparait entierement quand le
// superviseur redemarre - ce qui est arrive quatre fois le soir du 01/08.
//
// Une zone vide se lirait donc « cet agent n'a rien a faire » alors que la
// verite peut etre « son plan n'est plus lisible ». **Le vide doit dire lequel
// des deux il est.**
//
// CE QU'ON S'INTERDIT DE DIRE, et c'est le coeur du module : « plan disparu ».
// Un agent eteint qui n'a JAMAIS eu de plan est dans le meme etat qu'un agent
// eteint qui en avait un - la donnee ne distingue pas les deux. Affirmer qu'un
// plan a existe serait une affirmation d'etat non mesuree, c'est-a-dire le
// voyant vert sous une autre forme, plus confortable que le silence.
//
// On ne parle donc PAS du sort du plan, on parle de sa LISIBILITE :
//   - agent en marche, rien             -> « aucune tache annoncee » (fait mesure)
//   - agent eteint                      -> « plan non lisible » (fait mesure aussi,
//                                          et qui n'affirme pas qu'il y en a eu un)
//
// Les deux enonces sont vrais sans rien supposer. C'est la formulation de
// Jarvis, retenue le 02/08 apres que la mienne - « un plan qu'on ne peut plus
// lire » - se soit revelee supposer deja qu'il y en avait eu un.

import { STATUS } from "./status-agent.mjs";

/**
 * @param {string|undefined} statut  l'etat de l'agent (voir status-agent.mjs)
 * @param {object|null|undefined} plan  `{total, faits, en_cours, etape, sous_agent_masque}` ou null
 * @returns {{genre: "plan"|"vide"|"illisible", plan: object|null, phrase: string}}
 */
export function lecturePlan(statut, plan) {
  // ARRETE : la session qui aurait pu porter un plan n'existe plus. Ce qui
  // reste en memoire, s'il en reste, decrit une session finie - le montrer
  // serait rendre un souvenir comme une mesure.
  if (statut === STATUS.STOPPED || statut === undefined || statut === null) {
    return { genre: "illisible", plan: null, phrase: "plan non lisible, agent éteint" };
  }
  // EN MARCHE ET RIEN : l'agent est la et n'a rien declare. C'est une mesure,
  // pas une absence de mesure.
  if (!plan || typeof plan.total !== "number") {
    return { genre: "vide", plan: null, phrase: "aucune tâche annoncée" };
  }
  return { genre: "plan", plan, phrase: `${plan.faits} sur ${plan.total}` };
}
