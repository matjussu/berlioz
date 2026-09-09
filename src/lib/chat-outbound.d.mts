// Types des helpers de projection des MEDIAS SORTANTS (agent -> canal). Meme
// patron que chat-inbound.d.mts : module .mjs chargeable par node (vecteurs) ET
// par le front.

export interface OutboundParams {
  agent: string;
  key: string;
  kind: "photo" | "document";
  text?: string;
  at: string;
  via: string;
  nom?: string;
  taille?: number;
  mime?: string;
}

export interface OutboundUpdateParams {
  agent?: string;
  key: string;
  state: "sent" | "error";
  dataUri?: string;
  taille?: number;
  mime?: string;
  erreur?: string;
}

/** Etat d'un media sortant. `pending` ne dit PAS "envoye" : il dit "en cours".
 *  L'issue est `sent` ou `error`, jamais une absence. */
export interface OutboundMedia {
  state: "pending" | "sent" | "error";
  dataUri?: string;
  nom?: string;
  taille?: number;
  mime?: string;
  erreur?: string;
}

/** Forme d'une bulle sortante. Assignable a ChatMessage. */
export interface OutboundBubble {
  role: "assistant";
  text: string;
  done: boolean;
  at: string;
  kind: "photo" | "document";
  key: string;
  sortant: true;
  source: { channel: "telegram"; via: string };
  media: OutboundMedia;
}

export declare function outboundBubble(p: OutboundParams): OutboundBubble;

/** Generique : preserve le type des messages du fil. Cle inconnue = liste
 *  rendue telle quelle (on n'invente pas une bulle depuis un update). */
export declare function mergeOutboundUpdate<T extends { key?: string; sortant?: boolean }>(
  list: T[],
  p: OutboundUpdateParams,
): T[];

/** Taille lisible pour le chip. Rend "" si inconnue : on n'invente pas un 0. */
export declare function tailleLisible(octets?: number | null): string;
