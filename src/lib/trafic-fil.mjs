// Projection PURE du trafic AGENT->AGENT dans le fil de conversation (Lot 7).
//
// Le trafic inter-agents (events bus.message) n'a plus sa bande séparée : il
// vit dans le fil de chaque agent, en bulles distinctes, comme les entrants de
// canal (patron chat-inbound.mjs). Ce module ne mesure rien et ne re-route
// rien : il DÉRIVE une VUE. Pur, chargeable par node (vecteur trafic-fil.test
// .mjs) ET par le front. Patron etat-agent / contexte-detail / fil-enrichi.
//
// CORPS DU PAYLOAD (refonte chat, lot A, 2026-09-17). L'enveloppe bus porte un
// `payload` qui transite VERBATIM (bus.mjs ENVELOPE_KEYS l'inclut ; supervisor
// .mjs écrit l'envelope COMPLET sur bus.message ; useRoster la passe entière au
// reducer). La bulle projette donc ce corps : payload.text en prose (peer.texte),
// payload.image en INDICATEUR par ref (peer.image) - les octets ne transitent
// jamais par le payload (voie __vision serveur, jamais renvoyée au bus, cf
// agent-input.mjs). Sans text ni image, la bulle reste sans corps : on
// n'invente rien. Le nom du pair est DÉNORMALISÉ à la capture (vérité
// historique : le nom au moment de l'échange), et la garde ci-dessous garantit
// que le pair est connu.
//
// (Le commentaire précédent - "l'enveloppe porte {id,ts,from,to,type}, PAS de
// corps" - était FAUX depuis Lot 7 et masquait un corps qui existait : mesuré
// au gate du 2026-09-17. Corrigé avec le comportement, dans le même changement,
// règle 13.)

/** Indicateur d'image d'un échange inter-agent. Les OCTETS ne transitent jamais
 *  par le payload (voie __vision serveur, jamais renvoyée au bus, cf agent-input
 *  .mjs) : côté fil, une image est une RÉFÉRENCE courte transmissible, ou un
 *  rejet d'entrée nommé (règle 9 : jamais muet). On ne garde que ces deux
 *  formes ; tout le reste ne fabrique aucun indicateur. */
function corpsImage(img) {
  if (!img || typeof img !== "object") return undefined;
  if (typeof img.ref === "string") return { ref: img.ref };
  if (typeof img.error === "string") {
    return typeof img.detail === "string" ? { error: img.error, detail: img.detail } : { error: img.error };
  }
  return undefined;
}

/**
 * Construit une bulle "peer" (trafic agent->agent) pour le fil.
 * `key = env.id` sert la déduplication (le bus est at-least-once, un même
 * message peut être re-livré). Le CORPS vient de env.payload : `peer.texte`
 * (prose) et `peer.image` (indicateur par ref, ou rejet nommé) ; le champ
 * ChatMessage `text` reste vide, le corps de l'échange vivant sous `peer`.
 *
 * @param {{id:string,ts:string,from:string,to:string,type:string,payload?:{text?:string,image?:object}}} env
 * @param {"emission"|"reception"} direction sens VU DEPUIS l'agent dont c'est le fil
 * @param {string} fromNom nom d'affichage de l'émetteur, résolu à la capture
 * @param {string} toNom nom d'affichage du destinataire, résolu à la capture
 * @param {{saboteCorps?:boolean}} [opts] falsification règle 9 : sous
 *   saboteCorps, la bulle est construite SANS corps malgré un payload réel.
 */
export function bulleTrafic(env, direction, fromNom, toNom, { saboteCorps = false } = {}) {
  const payload = env.payload ?? {};
  const texte = saboteCorps ? "" : typeof payload.text === "string" ? payload.text : "";
  const image = saboteCorps ? undefined : corpsImage(payload.image);
  const peer = { from: env.from, to: env.to, fromNom, toNom, direction, type: env.type, texte };
  if (image) peer.image = image;
  return { role: "peer", text: "", done: true, at: env.ts, key: env.id, peer };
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
 * DIFFUSION to:"*" (décision Jarvis, order 2026-09-17-1027) : "*" n'est pas un
 * agent résolvable à la capture ; on projette UNE bulle émission chez
 * l'émetteur seul (toNom "tous"), PAS de fan-out vers chaque destinataire (le
 * foyer d'un broadcast, c'est la vue équipe, différée). Pas de réception.
 *
 * Retourne le prochain record `messages`, ou la MÊME référence quand rien ne
 * change (sabotage, garde, ou déduplication) - le reducer renvoie alors `state`
 * inchangé.
 *
 * GARDE : `from` doit être un agent connu, et `to` un agent connu OU "*". Une
 * enveloppe dont un bout est un connecteur (tg:*) ou une entrée humaine a déjà
 * sa surface (la Conversation, via chat.inbound) : la re-projeter ici la
 * dupliquerait. On dérive le trafic agent->agent, rien d'autre.
 *
 * FALSIFICATION règle 9, DEUX leviers INJECTÉS (le reducer passe les booléens ;
 * uiSabotaged est localStorage-only, donc inerte en node --test) :
 *  - `sabote` (uiSabotaged "trafic-non-capte") : on ne capte RIEN -> aucune
 *    bulle malgré un vrai échange. Garde "l'échange apparaît dans le fil".
 *  - `saboteCorps` (uiSabotaged "trafic-corps-vide") : la bulle est construite
 *    SANS corps malgré un payload réel. Garde "la bulle porte le contenu de
 *    l'échange" ; sans lui, rien ne garderait que le corps est bien projeté.
 *
 * @param {Record<string, any[]>} messages record par slug d'agent
 * @param {Record<string, {name?:string}>} agents inventaire des agents connus
 * @param {{id:string,ts:string,from:string,to:string,type:string,payload?:object}|null|undefined} env
 * @param {{sabote?:boolean,saboteCorps?:boolean}} [opts]
 * @returns {Record<string, any[]>}
 */
export function capterTrafic(messages, agents, env, { sabote = false, saboteCorps = false } = {}) {
  // Levier qui ment (règle 9) : rien capté, le fil reste tel quel.
  if (sabote) return messages;
  // Garde : enveloppe absente, agents absents, ou `from` pas un agent connu.
  // Une preuve sur zéro élément ne fabrique pas de bulle (forme dégénérée
  // interdite).
  if (!env || !agents || !agents[env.from]) return messages;

  // `to` doit être un agent connu, SAUF la diffusion "*". Un connecteur (tg:*)
  // ou un inconnu en `to` reste droppé - jamais confondu avec le broadcast.
  const broadcast = env.to === "*";
  if (!broadcast && !agents[env.to]) return messages;

  const nom = (slug) => agents[slug]?.name ?? slug;
  const fromNom = nom(env.from);
  const toNom = broadcast ? "tous" : nom(env.to);
  const opts = { saboteCorps };

  const listeFrom = messages[env.from] ?? [];
  const nextFrom = ajouter(listeFrom, bulleTrafic(env, "emission", fromNom, toNom, opts));

  // Diffusion : une seule bulle émission chez l'émetteur, pas de fan-out.
  if (broadcast) {
    return nextFrom === listeFrom ? messages : { ...messages, [env.from]: nextFrom };
  }

  const auto = env.from === env.to;
  if (auto) {
    // Auto-message (from === to) : un seul fil. La bulle de réception dédup sur
    // `key` contre l'émission déjà ajoutée -> une seule bulle. Cas de bord.
    const nextAuto = ajouter(nextFrom, bulleTrafic(env, "reception", fromNom, toNom, opts));
    return nextAuto === listeFrom ? messages : { ...messages, [env.from]: nextAuto };
  }

  const listeTo = messages[env.to] ?? [];
  const nextTo = ajouter(listeTo, bulleTrafic(env, "reception", fromNom, toNom, opts));

  // Re-livraison intégrale (les deux bulles déjà présentes) : même référence,
  // le reducer renverra `state` inchangé.
  if (nextFrom === listeFrom && nextTo === listeTo) return messages;

  return { ...messages, [env.from]: nextFrom, [env.to]: nextTo };
}
