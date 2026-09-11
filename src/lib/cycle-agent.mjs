// LES GESTES DE CYCLE DE VIE D'UNE FICHE : endormir, reveiller, relancer,
// arreter - lequel est offert, et lequel a un sens dans l'etat reel de l'agent.
//
// Refonte V7, lot 2a (ordre du 11/09, 14h20) : "Endormir / reveiller / arreter
// depuis l'en-tete, etats Endormi et Arrete distincts (etat-agent.mjs), bouton
// desactive quand le geste n'a pas de sens". Module PUR, patron etat-agent.mjs.
//
// DEUX EMPLACEMENTS, pas trois boutons. Le premier porte le verbe qui a un sens
// dans l'etat : on endort un agent vivant, on REVEILLE un endormi, on RELANCE
// un arrete. Le verbe differe entre endormi et arrete, et c'est voulu : la
// difference entre les deux etats se lit alors aussi dans le geste, pas
// seulement dans la puce. Le second est Arreter.
//
// CE QUE LE MOTEUR SAIT FAIRE, lu dans le code le 11/09 (sidecar/src/supervisor.mjs) :
//   - `agent.suspend` (l.4660) endort un agent vivant, et REFUSE un agent deja
//     arrete (`suspendu: false`).
//   - `agent.start` -> `startAgent` (l.2104) reveille un endormi : il le retire
//     de `suspendus` et efface son etat persiste (`marquerReveille`).
//   - `agent.stop` -> `stopAgent` (l.3350) n'agit QUE sur un enfant vivant
//     (`entry?.child && entry.status !== STOPPED`). Sur un endormi, il ne fait
//     rien : l'agent reste dans `suspendus` et se reveillera au premier message.
//     Sur un agent en file, il ne le retire pas de `startQueue`. Offrir "Arreter"
//     dans ces deux etats serait peindre une porte qui ne s'ouvre pas : le
//     bouton est desactive, et sa raison le dit. Le moteur ne bouge pas pendant
//     la refonte (spec §2) : c'est un manque nomme au BACKLOG, pas corrige ici.
//
// FALSIFICATION regle 9 - `endormi-comme-arrete` (levier existant, uiSabotage.ts) :
// injecte ici par l'appelant, il fait retomber un endormi sur son statut
// ordinaire. L'en-tete offre alors "Relancer" a un endormi : la distinction
// Endormi / Arrete est perdue dans le geste, et le vecteur doit rougir.

import { statutAffiche } from "./etat-agent.mjs";
import { STATUS } from "./status-agent.mjs";

const offert = (action, libelle) => ({ action, libelle, actif: true, raison: null });
const refuse = (action, libelle, raison) => ({ action, libelle, actif: false, raison });
const ARRET_OK = { actif: true, raison: null };

/**
 * @param {object | null | undefined} agent  `AgentStatus`
 * @param {{ sabote?: boolean }} [o]  `sabote` : levier `endormi-comme-arrete`, INJECTE
 * @returns {{
 *   principal: { action: "endormir" | "reveiller" | "relancer", libelle: string, actif: boolean, raison: string | null },
 *   arreter: { actif: boolean, raison: string | null },
 * }}
 */
export function gestesCycle(agent, { sabote = false } = {}) {
  const fin = statutAffiche(agent, { sabote }).cle;
  if (fin === "endormi") {
    return {
      principal: offert("reveiller", "Réveiller"),
      arreter: {
        actif: false,
        raison: "Endormi : il se réveillera au premier message. Réveillez-le pour pouvoir l'arrêter.",
      },
    };
  }
  if (fin === "en-file") {
    const raison = "En file : il démarrera dès qu'un créneau se libère.";
    return { principal: refuse("reveiller", "Réveiller", raison), arreter: { actif: false, raison } };
  }
  switch (agent?.status) {
    case STATUS.IDLE:
    case STATUS.WORKING:
      return { principal: offert("endormir", "Endormir"), arreter: ARRET_OK };
    case STATUS.STARTING:
      return {
        principal: refuse("endormir", "Endormir", "Il démarre : il pourra être endormi une fois démarré."),
        arreter: ARRET_OK,
      };
    case STATUS.STOPPED:
    case STATUS.ERROR:
      return {
        principal: offert("relancer", "Relancer"),
        arreter: { actif: false, raison: "Il est déjà arrêté." },
      };
    default: {
      // Statut absent : on ne sait rien de lui, aucun geste n'est offert.
      const raison = "État inconnu : aucun geste n'est offert.";
      return { principal: refuse("endormir", "Endormir", raison), arreter: { actif: false, raison } };
    }
  }
}
