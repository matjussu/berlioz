// États fins d'un agent (Lot 5). Le vocabulaire de STATUT (status-agent.mjs)
// reste la source unique sous contrat d'exhaustivité (test-status-enum) : on n'y
// ajoute AUCUNE valeur. Un agent endormi ou en file d'attente a le statut STOPPED
// comme un agent arrêté ; l'état fin est DÉRIVÉ de drapeaux d'affichage posés par
// le reducer à partir des events que le moteur émet déjà (agent.suspendu /
// reveille / start-differe, supervisor.mjs). Module pur, partagé front/vecteurs
// (patron contexte-detail.mjs / chat-inbound.mjs).
//
// PARTAGE DES RESPONSABILITÉS AVEC LES LIBELLÉS DE STATUT. Les libellés des
// statuts ORDINAIRES (Arrêté/Démarrage/...) restent dans AgentPane, typés
// `Record<AgentState, string>` : ce type FORCE tsc à couvrir les cinq valeurs,
// c'est le verrou d'exhaustivité du bureau (le mobile a son vecteur runtime). On
// ne le déplace pas ici, où un objet .mjs le perdrait. `statutAffiche` ne porte
// donc que les DEUX libellés des états fins (Endormi / En file) ; pour un statut
// ordinaire il rend seulement la `cle`, et l'appelant retombe sur STATUS_LABEL.

import { STATUS } from "./status-agent.mjs";

/**
 * Applique un event de cycle de vie aux DRAPEAUX d'affichage d'un agent. Pur :
 * (agent, event) -> agent. Les events viennent du moteur (déjà émis) ; c'est le
 * reducer qui appelle ceci. `agent.status` non-stopped et `host.down` effacent
 * les drapeaux ailleurs (l'agent est alors vivant, ou franchement arrêté).
 *  - agent.suspendu   -> endormi (réveil auto au prochain message)
 *  - agent.reveille   -> plus endormi
 *  - agent.start-differe -> en file (cold-start bloqué au plafond MAX_AWAKE)
 *  - agent.reveil-differe -> aucun effet (l'agent reste endormi, réveil reporté)
 */
export function appliquerLifecycle(agent, event) {
  const params = event?.params ?? {};
  switch (event?.event) {
    case "agent.suspendu":
      return { ...agent, suspendu: { raison: params.raison ?? "idle" }, enFile: null };
    case "agent.reveille":
      return { ...agent, suspendu: null };
    case "agent.start-differe":
      return { ...agent, enFile: { position: params.file ?? null }, suspendu: null };
    default:
      // reveil-differe et tout autre : pas d'effet sur l'état fin.
      return agent;
  }
}

/**
 * État fin dérivé. Ordre : en file, puis endormi, puis le statut ordinaire. Les
 * drapeaux ne coexistent qu'avec STOPPED (le reducer les efface dès que l'agent
 * redevient vivant), donc la garde `=== STOPPED` évite qu'un drapeau périmé
 * masque un agent qui tourne.
 *
 * Rend `libelle` UNIQUEMENT pour les états fins (Endormi / En file) ; pour un
 * statut ordinaire, `libelle` est absent et l'appelant lit STATUS_LABEL[cle].
 *
 * FALSIFICATION règle 9 - endormi-comme-arrete : sous ce levier (injecté depuis
 * uiSabotaged, localStorage-only), un endormi retombe sur son statut ordinaire
 * (STOPPED -> "Arrêté" au rendu) : la distinction Endormi/Arrêté - toute la
 * valeur du bouton Endormir - est perdue.
 *
 * @returns {{cle: string|null, libelle?: string, raison?: string, position?: number|null}}
 */
export function statutAffiche(agent, { sabote = false } = {}) {
  const s = agent?.status ?? null;

  if (agent?.enFile && s === STATUS.STOPPED) {
    return { cle: "en-file", libelle: "En file", position: agent.enFile.position ?? null };
  }
  if (agent?.suspendu && s === STATUS.STOPPED) {
    // FORME INTERDITE : retomber sur le statut ordinaire, donc "Arrêté" au rendu.
    if (sabote) return { cle: s };
    return { cle: "endormi", libelle: "Endormi", raison: agent.suspendu.raison };
  }
  return { cle: s };
}
