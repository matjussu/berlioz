// Projection PURE des messages ENTRANTS de canal (Telegram) dans le fil.
//
// Le chemin d'ENTREE agent (bus channel-in -> agent-child) est inchange : ces
// helpers ne servent QUE l'affichage. Une bulle entrante est role:"user",
// alignee comme ce que Matteo a ecrit, marquee "via Telegram" par `source`, et
// porte une `key` de correlation `${connecteur}:${message_id}`. Le connecteur
// emet la bulle a la reception (chat.inbound) puis, quand un travail asynchrone
// aboutit (transcription STT, telechargement photo), un update (chat.inbound
// .update) qui retrouve SA bulle par cle.
//
// Rangement par slug d'AGENT (state.messages[agent]) et correlation par cle
// sont deux choses distinctes : le reducer range, ces helpers construisent et
// fusionnent.

/**
 * Construit la bulle entrante. `kind` absent = texte (retro-compatible avec les
 * bulles user locales, qui n'ont pas de kind). Vocal et photo naissent en
 * attente : la transcription (en bloc, pas mot-a-mot) et l'image (data URI)
 * arrivent par un update ulterieur.
 * @param {{agent:string,key:string,kind?:"text"|"voice"|"photo",text?:string,at:string,via:string}} p
 */
export function inboundBubble(p) {
  const bubble = {
    role: "user",
    text: p.text ?? "",
    done: true,
    at: p.at,
    kind: p.kind ?? "text",
    source: { channel: "telegram", via: p.via },
    key: p.key,
  };
  if (p.kind === "voice") bubble.transcription = { state: "pending" };
  if (p.kind === "photo") bubble.media = { state: "pending" };
  return bubble;
}

/**
 * Fusionne un update (transcription et/ou media) dans la bulle qui porte la
 * meme cle. Les autres messages et l'ordre sont preserves. Cle absente = liste
 * rendue TELLE QUELLE (meme reference) : l'entrant est toujours emis AVANT
 * l'update par le meme connecteur, donc une cle introuvable est un cas qui ne
 * se produit pas en fonctionnement normal ; on ne fabrique pas une bulle
 * orpheline pour un update qui n'a pas de bulle.
 * @param {Array} list messages du fil de l'agent
 * @param {{key:string,transcription?:object,media?:object}} p
 */
export function mergeInboundUpdate(list, p) {
  let touched = false;
  const next = list.map((m) => {
    if (m.key !== p.key) return m;
    touched = true;
    const merged = { ...m };
    if (p.transcription) merged.transcription = p.transcription;
    if (p.media) merged.media = p.media;
    return merged;
  });
  return touched ? next : list;
}
