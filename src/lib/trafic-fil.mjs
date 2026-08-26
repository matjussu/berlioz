// Projection PURE du trafic AGENT->AGENT dans le fil de conversation (Lot 7).
//
// Le trafic inter-agents (events bus.message) n'a plus sa bande séparée : il
// vit dans le fil de chaque agent, en bulles distinctes, comme les entrants de
// canal (patron chat-inbound.mjs). Ce module ne mesure rien et ne re-route
// rien : il DÉRIVE une VUE. Pur, chargeable par node (vecteur trafic-fil.test
// .mjs) ET par le front. Patron etat-agent / contexte-detail / fil-enrichi.
//
// NonMesure : l'enveloppe bus porte { id, ts, from, to, type } - PAS de corps
// de texte. La bulle ne fabrique donc aucun texte ; elle porte le pair, le sens
// (émission/réception), le type et l'heure. Le nom du pair est DÉNORMALISÉ à la
// capture : c'est la vérité historique d'un journal chronologique (le nom au
// moment de l'échange), et la garde ci-dessous garantit qu'il est connu.

/**
 * Construit une bulle "peer" (trafic agent->agent) pour le fil.
 * `key = env.id` sert la déduplication (le bus est at-least-once, un même
 * message peut être re-livré). Aucun texte : l'enveloppe n'en porte pas.
 *
 * @param {{id:string,ts:string,from:string,to:string,type:string}} env
 * @param {"emission"|"reception"} direction sens VU DEPUIS l'agent dont c'est le fil
 * @param {string} fromNom nom d'affichage de l'émetteur, résolu à la capture
 * @param {string} toNom nom d'affichage du destinataire, résolu à la capture
 */
export function bulleTrafic(env, direction, fromNom, toNom) {
  return {
    role: "peer",
    text: "",
    done: true,
    at: env.ts,
    key: env.id,
    peer: { from: env.from, to: env.to, fromNom, toNom, direction, type: env.type },
  };
}

/** Append avec déduplication sur `key` (= env.id). Retourne la MÊME référence
 *  si une bulle peer de cette clé existe déjà : un même message re-livré ne
 *  crée pas de doublon. */
function ajouter(list, bulle) {
  if (list.some((m) => m.role === "peer" && m.key === bulle.key)) return list;
  return [...list, bulle];
}

/**
 * Capte un event bus.message dans le fil : une bulle "peer" côté ÉMETTEUR
 * (messages[from], sens "emission") ET une côté DESTINATAIRE (messages[to],
 * sens "reception"). Les deux agents voient l'échange dans LEUR fil.
 *
 * Retourne le prochain record `messages`, ou la MÊME référence quand rien ne
 * change (sabotage, garde, ou déduplication) - le reducer renvoie alors `state`
 * inchangé.
 *
 * GARDE : from ET to doivent être des agents connus (state.agents). Une
 * enveloppe dont un bout est un connecteur (tg:*) ou une entrée humaine a déjà
 * sa surface (la Conversation, via chat.inbound) : la re-projeter ici la
 * dupliquerait. On dérive le trafic agent->agent, rien d'autre.
 *
 * FALSIFICATION règle 9 - `sabote` INJECTÉ (le reducer passe
 * uiSabotaged("trafic-non-capte"), qui est localStorage-only donc inerte en
 * node --test) : sous levier, on ne capte RIEN -> aucune bulle malgré un vrai
 * échange. Le vecteur qui exige "l'échange apparaît dans le fil" rougit alors.
 * Sans ce levier, "le fil montre le trafic agent->agent" ne serait gardé par
 * rien.
 *
 * @param {Record<string, any[]>} messages record par slug d'agent
 * @param {Record<string, {name?:string}>} agents inventaire des agents connus
 * @param {{id:string,ts:string,from:string,to:string,type:string}|null|undefined} env
 * @param {{sabote?:boolean}} [opts]
 * @returns {Record<string, any[]>}
 */
export function capterTrafic(messages, agents, env, { sabote = false } = {}) {
  // Levier qui ment (règle 9) : rien capté, le fil reste tel quel.
  if (sabote) return messages;
  // Garde : enveloppe absente, ou un bout n'est pas un agent connu. Une preuve
  // sur zéro élément ne fabrique pas de bulle (forme dégénérée interdite).
  if (!env || !agents || !agents[env.from] || !agents[env.to]) return messages;

  const nom = (slug) => agents[slug]?.name ?? slug;
  const fromNom = nom(env.from);
  const toNom = nom(env.to);

  const auto = env.from === env.to;
  const listeFrom = messages[env.from] ?? [];
  const nextFrom = ajouter(listeFrom, bulleTrafic(env, "emission", fromNom, toNom));

  if (auto) {
    // Auto-message (from === to) : un seul fil. La bulle de réception dédup sur
    // `key` contre l'émission déjà ajoutée -> une seule bulle. Cas de bord.
    const nextAuto = ajouter(nextFrom, bulleTrafic(env, "reception", fromNom, toNom));
    return nextAuto === listeFrom ? messages : { ...messages, [env.from]: nextAuto };
  }

  const listeTo = messages[env.to] ?? [];
  const nextTo = ajouter(listeTo, bulleTrafic(env, "reception", fromNom, toNom));

  // Re-livraison intégrale (les deux bulles déjà présentes) : même référence,
  // le reducer renverra `state` inchangé.
  if (nextFrom === listeFrom && nextTo === listeTo) return messages;

  return { ...messages, [env.from]: nextFrom, [env.to]: nextTo };
}
