// Projection PURE des MEDIAS SORTANTS (agent -> canal) dans le fil.
//
// Miroir de `chat-inbound.mjs`, et deliberement son miroir : meme motif de
// bulle posee puis retrouvee par cle, memes trois etats. Le fil montrait une
// moitie de conversation - une photo que Matteo ENVOIE s'affichait, une photo
// que l'agent envoie non (mesure du 09/09). C'est cette asymetrie qu'on ferme.
//
// SEULS LES MEDIAS PASSENT ICI, jamais le texte. Le texte d'un agent est deja
// dans le fil par `chat.stream` (son tour) : lui poser une bulle de plus le
// ferait apparaitre DEUX fois. Ce module ne parle donc que de ce qui n'a
// aucune autre voie pour se montrer.
//
// L'ETAT D'ECHEC EST LE POINT, autant que la vignette. Un envoi refuse
// (destination interdite, fichier introuvable, trop lourd) ne vivait que dans
// `sent.jsonl` : personne ne le voyait. Une bulle posee en `pending` puis
// passee a `error` rend le refus VISIBLE la ou Matteo regarde. C'est la
// discipline D2 portee a l'ecran : ne jamais afficher une livraison qu'on n'a
// pas faite, et ne jamais taire celle qui a echoue.
//
// La cle est l'ID D'ENVELOPPE : il existe AVANT l'envoi (contrairement au
// telegram_message_id, qui n'arrive qu'apres), il est unique, et c'est deja la
// cle de `sent.jsonl` - la meme cle relie donc ce que Matteo voit a la ligne
// de trace sur disque.

/**
 * Construit la bulle d'un media sortant, en ATTENTE. L'issue (envoye / echec)
 * arrive par un update ulterieur : au moment ou on la pose, on ne sait pas
 * encore si l'envoi aboutira, et la bulle ne doit rien affirmer de plus.
 *
 * @param {{agent:string, key:string, kind:"photo"|"document", at:string,
 *          via:string, nom?:string, taille?:number, mime?:string, text?:string}} p
 */
export function outboundBubble(p) {
  return {
    role: "assistant",
    text: p.text ?? "",
    done: true,
    at: p.at,
    kind: p.kind,
    key: p.key,
    sortant: true,
    source: { channel: "telegram", via: p.via },
    media: {
      state: "pending",
      ...(p.nom ? { nom: p.nom } : {}),
      ...(p.taille != null ? { taille: p.taille } : {}),
      ...(p.mime ? { mime: p.mime } : {}),
    },
  };
}

/**
 * Fusionne l'issue dans SA bulle, retrouvee par cle. Rend la MEME liste
 * (meme reference) si la cle est inconnue : un update sans bulle ne doit rien
 * inventer - il vaut mieux un update perdu qu'une bulle fantome affirmant un
 * envoi dont on ignore tout.
 *
 * Les champs d'identite du media (nom, taille, mime) posés a l'intention sont
 * CONSERVES : l'update ne porte que l'issue, et ecraser le nom du fichier par
 * un update qui ne le contient pas viderait le chip au moment ou il devient
 * utile.
 *
 * @param {Array} list
 * @param {{key:string, state:"sent"|"error", dataUri?:string, erreur?:string}} p
 */
export function mergeOutboundUpdate(list, p) {
  const i = list.findIndex((m) => m.key === p.key && m.sortant);
  if (i === -1) return list;
  const prec = list[i];
  const suivant = {
    ...prec,
    media: {
      ...prec.media,
      state: p.state,
      ...(p.dataUri ? { dataUri: p.dataUri } : {}),
      ...(p.erreur ? { erreur: p.erreur } : {}),
    },
  };
  const copie = list.slice();
  copie[i] = suivant;
  return copie;
}

/** Taille lisible pour le chip. Rend "" si inconnue : on n'invente pas un 0. */
export function tailleLisible(octets) {
  if (octets == null || !Number.isFinite(octets)) return "";
  if (octets < 1024) return `${octets} o`;
  if (octets < 1024 * 1024) return `${(octets / 1024).toFixed(0)} Ko`;
  return `${(octets / (1024 * 1024)).toFixed(1)} Mo`;
}
