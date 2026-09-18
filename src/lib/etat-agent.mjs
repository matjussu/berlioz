// États fins d'un agent (Lot 5), puis LA PAUSE (ordre 2026-09-15-2053). Le
// vocabulaire de STATUT (status-agent.mjs) reste la source unique sous contrat
// d'exhaustivité (test-status-enum) : on n'y ajoute AUCUNE valeur. Un agent
// endormi ou en file d'attente a le statut STOPPED comme un agent arrêté ; l'état
// fin est DÉRIVÉ de drapeaux d'affichage posés par le reducer à partir des events
// que le moteur émet déjà (agent.suspendu / reveille / start-differe,
// supervisor.mjs). Module pur, partagé front/vecteurs (patron contexte-detail.mjs
// / chat-inbound.mjs).
//
// LES LIBELLÉS. Ceux des statuts ordinaires vivent dans la table typée de
// ChipEtat.tsx (`Record<CleEtat, Forme>`), verrou d'exhaustivité du bureau.
// `statutAffiche` ne porte un `libelle` que pour les états DÉRIVÉS (en file, en
// pause par endormissement, erreur par sortie en échec) ; pour un statut
// ordinaire il rend seulement la `cle`.
//
// LA PAUSE (décision de Matteo, 15/09, ordre 2053). Endormi et arrêté se lisent
// d'un seul mot, "En pause". La CLÉ reste distincte ("endormi" / "stopped") parce
// que la donnée l'est : le sommeil persiste dans services/sommeil.json et se
// réveille sur tout message, et Arrêter n'a pas de sens sur un endormi
// (cycle-agent.mjs). Seul le libellé est commun. La justification de l'ancienne
// distinction à l'écran, "un arrêté ne se réveille pas", est fausse depuis le
// 22/08 : maybeDemarrerParPair (supervisor.mjs l.1101-1125, lu le 15/09) démarre
// à froid un agent arrêté sur un message d'un pair ou de son canal.

import { STATUS } from "./status-agent.mjs";

/**
 * Applique un event de cycle de vie aux DRAPEAUX d'affichage d'un agent. Pur :
 * (agent, event) -> agent. Les events viennent du moteur (déjà émis) ; c'est le
 * reducer qui appelle ceci. `agent.status` non-stopped et `host.down` effacent
 * les drapeaux ailleurs (l'agent est alors vivant, ou franchement arrêté).
 *  - agent.suspendu   -> endormi (réveil auto au prochain message)
 *  - agent.reveille   -> plus endormi
 *  - agent.start-differe -> en file, avec sa RAISON : "plafond" (MAX_AWAKE) ou
 *    "memoire" (PR 3 du 16/09 : un agent inactif a été mis en pause pour lui)
 *  - agent.start-refuse -> motif de refus mémoire (N Mo libres, plancher) : l'agent
 *    reste ce qu'il était, la fiche dit pourquoi il n'a pas démarré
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
      return {
        ...agent,
        enFile: {
          position: params.file ?? null,
          raison: params.raison ?? "plafond",
          dispo: params.dispo ?? null,
          plancher: params.plancher ?? null,
        },
        suspendu: null,
        refusMemoire: null,
      };
    case "agent.start-refuse":
      return { ...agent, refusMemoire: { dispo: params.dispo ?? null, plancher: params.plancher ?? null }, enFile: null };
    case "agent.arrete":
      // Arrêt EXPLICITE (bouton Arrêter des réglages, geste « éteindre » du
      // téléphone ; ordre 2026-09-18-1429). L'agent n'est plus ni en pause ni en
      // file : on efface TOUS les drapeaux d'état fin pour que la fiche le lise
      // « arrêté », pas « En pause » / « En file ». Émis par stopAgent(purge) sur
      // un endormi ou un en-file — les seuls cas où aucun agent.status STOPPED ne
      // suivrait la sortie d'un enfant (il n'y en avait pas).
      return { ...agent, suspendu: null, enFile: null, refusMemoire: null };
    default:
      // reveil-differe et tout autre : pas d'effet sur l'état fin.
      return agent;
  }
}

/**
 * État fin dérivé. Ordre : en file, puis endormi, puis sortie en échec, puis le
 * statut ordinaire. Les drapeaux ne coexistent qu'avec STOPPED (le reducer les
 * efface dès que l'agent redevient vivant), donc la garde `=== STOPPED` évite
 * qu'un drapeau périmé masque un agent qui tourne.
 *
 * LA SORTIE EN ÉCHEC. `child.on("exit")` remet le statut à STOPPED quelle que
 * soit la cause (supervisor.mjs l.3025, et test:crash le vérifie : SIGKILL ->
 * stopped). Seule l'observabilité dit l'échec : `health.state === "dead"` quand
 * le code de sortie est non nul (l.3032). Sans cette lecture, un crash
 * s'afficherait "En pause" : un état calme sur un échec. LIMITE, nommée au
 * BACKLOG : un kill par signal (SIGKILL, OOM) sort avec un code null, donc
 * "stopped", et se lit "En pause".
 *
 * @param {object | null | undefined} agent  `AgentStatus`
 * @param {{ sante?: string | null }} [o]  `sante` : `observed.health.state`
 * @returns {{cle: string|null, libelle?: string, raison?: string, position?: number|null, sortie?: boolean}}
 */
export function statutAffiche(agent, { sante = null } = {}) {
  const s = agent?.status ?? null;
  // LE REFUS MÉMOIRE (PR 3 du 16/09) est un MOTIF posé sur l'état, pas un état :
  // la clé reste celle de l'agent (puces, flotte et gestes n'ont rien à changer),
  // seule la fiche lit `refus` pour dire pourquoi le démarrage n'a pas eu lieu.
  const refus = s === STATUS.STOPPED && agent?.refusMemoire ? agent.refusMemoire : null;
  const motif = (e) => (refus ? { ...e, refus } : e);

  if (agent?.enFile && s === STATUS.STOPPED) {
    return {
      cle: "en-file",
      libelle: "En file",
      position: agent.enFile.position ?? null,
      raison: agent.enFile.raison ?? "plafond",
      dispo: agent.enFile.dispo ?? null,
      plancher: agent.enFile.plancher ?? null,
    };
  }
  if (agent?.suspendu && s === STATUS.STOPPED) {
    return motif({ cle: "endormi", libelle: "En pause", raison: agent.suspendu.raison });
  }
  if (s === STATUS.STOPPED && sante === "dead") {
    return motif({ cle: STATUS.ERROR, libelle: "Erreur", sortie: true });
  }
  return motif({ cle: s });
}

/**
 * La ligne d'heure de l'écran d'état, au patron unique "X à [HH:MM | non mesuré]"
 * (décision de Matteo relayée le 15/09 à 21h35 : le même agent se lit pareil sur
 * la flotte et dans sa fiche). Rend le préfixe et l'instant ISO ; la mise en
 * forme (formatClock, NonMesure) est celle de l'appelant.
 *
 * LA SEULE HEURE HONNÊTE est `stopped_at`, stampée par le moteur à la SORTIE
 * réelle du process (supervisor.mjs l.3028, vecteur test:stopped-at). Un statut
 * error VIVANT n'a aucune heure mesurée (agent.error ne porte pas d'heure,
 * AgentStatus pas de champ) : `iso` null, et l'écran rend le creux. Un endormi
 * restauré après un redémarrage de Berlioz non plus (entrée de registre neuve).
 *
 * FALSIFICATION règle 9 - `pause-heure-de-rendu` (injecté, uiSabotage étant
 * localStorage-only) : sous ce levier, l'heure manquante devient celle du rendu.
 * C'est exactement ce que stopped_at a été créé pour éviter : elle mentirait
 * après un rechargement.
 *
 * @param {object | null | undefined} agent  `AgentStatus`
 * @param {{ sante?: string | null, sabote?: boolean, maintenant?: number }} [o]
 * @returns {{ prefixe: "En pause" | "Erreur", iso: string | null } | null}  null hors pause et erreur
 */
export function heureEtat(agent, { sante = null, sabote = false, maintenant = Date.now() } = {}) {
  const cle = statutAffiche(agent, { sante }).cle;
  const prefixe =
    cle === "endormi" || cle === STATUS.STOPPED ? "En pause" : cle === STATUS.ERROR ? "Erreur" : null;
  if (!prefixe) return null;
  // stopped_at n'a de sens qu'apres une sortie : un statut error vivant n'en a pas.
  const mesure = agent?.status === STATUS.STOPPED ? (agent?.stopped_at ?? null) : null;
  // FORME INTERDITE, sous levier : une heure fabriquee a l'instant du rendu.
  return { prefixe, iso: mesure ?? (sabote ? new Date(maintenant).toISOString() : null) };
}
