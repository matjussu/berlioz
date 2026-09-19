// SORTIE D'UN TOUR capture depuis le flux SDK (utilise par capturerTour).
//
// POURQUOI CE MODULE. capturerTour (supervisor) accumulait le texte UNIQUEMENT
// depuis les text_delta (stream_event). Mesure Phase 0 (sonde 2, 2026-09-19,
// SDK claude-agent-sdk 0.3.215, includePartialMessages:true) : la sortie des
// commandes built-in SYNTHETIQUES du harnais (/context, /model, "Unknown
// command") arrive en message assistant COMPLET avec ZERO text_delta. Sans
// capter ce texte, capturerTour rendait VIDE pour ces commandes - le dispatch
// brut inter-agents (Lot B) ramenerait une sortie vide. Les skills du 26/08
// marchaient car ce sont de VRAIS tours modele (texte STREAME en deltas).
//
// La logique de repli est ici, PURE et testable a sec (le superviseur ne peut
// pas s'importer sans se demarrer).

/**
 * Texte d'un tour, a partir de la liste des payloads SDK vus pendant le tour.
 *
 * DELTAS PRIORITAIRES, repli sur le texte COMPLET SEULEMENT si 0 delta. Anti
 * double-comptage : un vrai tour modele emet son texte en deltas ET le re-emet
 * dans le message assistant final - additionner le doublerait. On prend donc les
 * deltas s'il y en a, sinon le texte des messages assistant complets.
 *
 * @param {Array<object>} payloads payloads SDK (msg.payload de {type:"stream"})
 * @param {{sabote?: boolean}} [opts] sabote = levier "built-in-assistant-ignore"
 *   (regle 9) : on ignore le texte assistant complet -> les built-in reviennent
 *   VIDES, la garantie "la sortie revient" rougit.
 * @returns {string} texte du tour (trim), "" si rien
 */
export function texteDuTour(payloads, { sabote = false } = {}) {
  let deltas = "";
  let complet = "";
  for (const p of payloads ?? []) {
    if (
      p?.type === "stream_event" &&
      p.event?.delta?.type === "text_delta" &&
      p.event.delta.text
    ) {
      deltas += p.event.delta.text;
    }
    if (!sabote && p?.type === "assistant") {
      const t = (p.message?.content ?? [])
        .filter((b) => b?.type === "text" && b.text)
        .map((b) => b.text)
        .join("");
      if (t) complet += t;
    }
  }
  return deltas.trim() || complet.trim();
}
