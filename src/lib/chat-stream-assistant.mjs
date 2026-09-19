// RENDU DU TEXTE D'UN MESSAGE ASSISTANT COMPLET dans le fil de conversation.
//
// Le reducer chat.stream (useRoster) ne faisait grossir la bulle de texte QUE
// depuis les text_delta (stream_event/content_block_delta/text_delta). Mesure
// Phase 0 (sonde 2, 2026-09-19) : la sortie des commandes built-in synthetiques
// (/context, /model) arrive UNIQUEMENT en message assistant COMPLET, ZERO
// text_delta. Sans la materialiser, /context et /model n'affichent RIEN dans le
// chat Berlioz (meme faux-vert que capturerTour cote moteur).
//
// PUR et testable a sec. La garde anti-double-comptage vit ici : un VRAI tour
// modele a deja rempli sa bulle par les deltas -> on ne re-ajoute pas le texte
// du message final. On ne materialise QUE le cas synthetique (0 delta).

/**
 * Rend la NOUVELLE liste de messages si un texte assistant complet doit etre
 * materialise, ou null si rien a faire (pas de texte, ou deja rendu par les
 * deltas, ou levier actif).
 *
 * @param {Array<{role:string,text?:string,done?:boolean}>} list messages courants de l'agent
 * @param {{message?:{content?:Array<{type:string,text?:string}>}}} payload payload SDK "assistant"
 * @param {{sabote?:boolean}} [opts] sabote = levier "assistant-complet-ignore" :
 *   on ignore le texte complet -> la bulle reste vide (rouge), la garantie tombe.
 * @returns {Array|null}
 */
export function materialiserTexteAssistant(list, payload, { sabote = false } = {}) {
  if (sabote) return null;
  const texte = (payload?.message?.content ?? [])
    .filter((c) => c?.type === "text" && c.text)
    .map((c) => c.text)
    .join("");
  if (!texte) return null;
  const l = list ?? [];
  const last = l[l.length - 1];
  // Un vrai tour modele : la derniere bulle est un assistant OUVERT deja rempli
  // par les deltas -> ne pas doubler. Cas synthetique (0 delta) : pas de bulle
  // ouverte a remplir, on en cree une.
  if (last && last.role === "assistant" && !last.done && last.text) return null;
  return [...l, { role: "assistant", text: texte, done: false, at: new Date().toISOString() }];
}
