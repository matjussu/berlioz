// LES GESTES DE CYCLE DE VIE D'UNE FICHE : mettre en pause, arreter - lequel est
// offert, et lequel a un sens dans l'etat reel de l'agent.
//
// Refonte V7, lot 2a (ordre du 11/09, 14h20), puis LA PAUSE (ordre 2026-09-15-2053,
// decision de Matteo). Module PUR, patron etat-agent.mjs.
//
// UN SEUL VERBE EN EN-TETE, et seulement sur un agent vivant ou qui demarre :
// "Mettre en pause" (agent.suspend). Sur un agent en pause, en erreur ou en file,
// l'ecran d'etat (states.tsx) porte l'UNIQUE geste de reprise : `principal` vaut
// alors null et l'en-tete n'offre plus rien. Avant, l'en-tete ET le corps offraient
// chacun leur bouton de reprise : c'etait le doublon.
//
// ARRETER descend dans les Reglages (onglet Moteur), conserve en action
// secondaire. Un geste sans objet reste desactive et dit pourquoi (ordre du 11/09).
//
// CE QUE LE MOTEUR SAIT FAIRE, lu dans le code le 11/09 et relu le 15/09
// (sidecar/src/supervisor.mjs) :
//   - `agent.suspend` endort un agent vivant, et REFUSE un agent deja arrete
//     (`suspendu: false`).
//   - `agent.start` -> `startAgent` reveille un endormi : il le retire de
//     `suspendus` et efface son etat persiste (`marquerReveille`).
//   - `agent.stop` -> `stopAgent` n'agit QUE sur un enfant vivant
//     (`entry?.child && entry.status !== STOPPED`). Sur un endormi il ne fait rien :
//     l'agent reste dans `suspendus` et se reveillera au premier message (mesure
//     moteur de verify/panneau-dock.verif.mjs). Sur un agent en file, il ne le
//     retire pas de `startQueue`. D'ou Arreter desactive dans ces deux etats.
//   - Depuis le 22/08, un agent ARRETE est lui aussi redemarre a froid par un
//     message d'un pair ou de son canal (`maybeDemarrerParPair`, l.1101-1125) :
//     aucun libelle d'Arreter ne promet donc l'absence de reveil.
//
// LE LEVIER `endormi-comme-arrete` NE VIT PLUS ICI. Il faisait retomber un endormi
// sur son statut ordinaire pour prouver que l'en-tete distinguait Reveiller de
// Relancer. Cette distinction a ete retiree par decision (ordre 2053), et l'option
// `sabote` qui la testait avec elle. Son nouveau sens vit dans le cablage du bouton
// de pause (AgentPane.tsx, uiSabotage.ts).

import { statutAffiche } from "./etat-agent.mjs";
import { STATUS } from "./status-agent.mjs";

const PAUSE = "Mettre en pause";
const pause = (actif, raison = null) => ({ action: "endormir", libelle: PAUSE, actif, raison });
const ARRET_OK = { actif: true, raison: null };
const arretRefuse = (raison) => ({ actif: false, raison });

/**
 * @param {object | null | undefined} agent  `AgentStatus`
 * @param {{ sante?: string | null }} [o]  `sante` : `observed.health.state` (un crash est une erreur)
 * @returns {{
 *   principal: { action: "endormir", libelle: string, actif: boolean, raison: string | null } | null,
 *   arreter: { actif: boolean, raison: string | null },
 * }}
 */
export function gestesCycle(agent, { sante = null } = {}) {
  const fin = statutAffiche(agent, { sante }).cle;
  switch (fin) {
    case STATUS.IDLE:
    case STATUS.WORKING:
      return { principal: pause(true), arreter: ARRET_OK };
    case STATUS.STARTING:
      return { principal: pause(false, "Il démarre : il pourra être mis en pause une fois démarré."), arreter: ARRET_OK };
    case "endormi":
      // ORDRE 2onglets (18/09) : Arreter est OFFERT sur un endormi. Le couper ne
      // demande plus de le reveiller d'abord - stopAgent(purge) le retire de
      // suspendus et efface son sommeil persiste, sans reveil. Aucune promesse de
      // non-reveil : un pair peut toujours le redemarrer a froid (22/08).
      return { principal: null, arreter: ARRET_OK };
    case "en-file":
      // Idem : Arreter le retire de la file (startQueue) au lieu de l'y laisser.
      return { principal: null, arreter: ARRET_OK };
    case STATUS.STOPPED:
      return { principal: null, arreter: arretRefuse("En pause : son processus est déjà coupé.") };
    case STATUS.ERROR:
      // Sortie en echec : le processus est deja coupe (child.on("exit") -> STOPPED,
      // quelle que soit la cause). Rien a couper, et surtout : on n'instruit PLUS
      // de le relancer avant de l'arreter (ordre 2onglets, "sans reveil prealable").
      return { principal: null, arreter: arretRefuse("En erreur : son processus est déjà coupé.") };
    default: {
      // Statut absent : on ne sait rien de lui, aucun geste n'est offert.
      const raison = "État inconnu : aucun geste n'est offert.";
      return { principal: pause(false, raison), arreter: arretRefuse(raison) };
    }
  }
}
