// REPONDRE A UN ARBITRAGE - une implementation, tous les appelants.
//
// POURQUOI ELLE N'EST PAS DANS LE SUPERVISEUR. Elle y a vecu quelques heures, et
// le vecteur du telephone a du en ecrire une COPIE pour s'en servir : le
// serveur mobile se monte sans superviseur. Un bras de vecteur qui exerce sa
// propre copie de la regle ne mesure que sa copie - c'est le motif de la
// doublure qui porte la garantie, deja paye ailleurs.
//
// Les deux surfaces, le verbe RPC et le vecteur appellent donc CECI.

import { sabotaged } from "../sabotage.mjs";

/**
 * @param {object} magasin le magasin des arbitrages
 * @param {{id: string, reponse: string, projet?: string|null}} params
 * @param {{origine: string, emettre?: (evt: string, params: object) => void}} ctx
 *
 * `par` vient de l'ORIGINE du geste, jamais de la charge utile : meme regle que
 * `decided_by` du hub, et pour la meme raison - « d'ou est venue cette
 * reponse » doit rester une question a laquelle on peut repondre. Le telephone
 * ne peut pas se declarer "ui".
 *
 * LE PROJET S'ATTACHE ICI, si Matteo le donne, avec sa trace. Jamais devine :
 * un arbitrage souleve avant que le projet soit connu ne porte pas forcement
 * sur celui que l'agent aura ensuite. Sans projet il reste consigne sans
 * projet - absent des vues projet, present sur l'accueil qui ne filtre pas.
 *
 * IL N'Y A AUCUNE ECRITURE DE DECISION ICI, et c'est le point de conception. La
 * decision de projet n'est pas recopiee au moment de repondre : elle est LUE
 * depuis le magasin par la vue projet (`decisionsDepuisArbitrages`). Deux
 * ecritures du meme fait donneraient un jour deux verites.
 *
 * sabotage `arbitrage-repond-sans-consigner` : la reponse est enregistree et le
 * projet n'est JAMAIS attache. L'arbitrage quitte les « en attente » sans
 * rejoindre les decisions du projet. C'est le defaut le plus couteux du lot
 * parce qu'il RESSEMBLE A UN SUCCES - l'ecran dit « repondu », le compte des
 * questions baisse, et la trace se perd en silence.
 */
export function repondreArbitrage(magasin, { id, reponse, projet = null }, { origine, emettre }) {
  const par = origine ?? "ui";
  if (projet && !sabotaged("arbitrage-repond-sans-consigner"))
    magasin.rattacher({ id, projet, par });
  const entree = magasin.repondre({ id, reponse, par });
  emettre?.("arbitrage.repondu", {
    id: entree.id,
    agent: entree.agent,
    projet: entree.projet,
    par,
  });
  return entree;
}
