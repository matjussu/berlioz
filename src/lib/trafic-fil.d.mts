// Types de la projection du trafic AGENT->AGENT dans le fil (Lot 7). Module en
// .mjs pour rester chargeable par node (vecteur trafic-fil.test.mjs) ET par le
// front. Même patron que chat-inbound.mjs / fil-enrichi.mjs.

import type { ChatMessage } from "../hooks/useRoster";

/** Enveloppe d'un event bus.message telle qu'elle arrive du moteur (agentHost).
 *  Elle porte un `payload` (transite verbatim) : agent-input.mjs le construit en
 *  { text, image?: { ref } }. Les octets d'image ne transitent jamais par là. */
export interface BusEnvelope {
  id: string;
  ts: string;
  from: string;
  to: string;
  type: string;
  reply_to?: string | null;
  payload?: {
    text?: string;
    image?: { ref?: string; error?: string; detail?: string };
    [k: string]: unknown;
  };
}

/** Bulle "peer" : trafic agent->agent projeté dans le fil. Assignable à
 *  ChatMessage (role "peer", champ `peer`). Le champ ChatMessage `text` reste
 *  vide ; le corps de l'échange vit sous `peer` (texte + indicateur image),
 *  dérivé du payload de l'enveloppe. */
export interface PeerBubble {
  role: "peer";
  text: string;
  done: boolean;
  at: string;
  key: string;
  peer: {
    from: string;
    to: string;
    fromNom: string;
    toNom: string;
    direction: "emission" | "reception";
    type: string;
    /** Prose de l'échange (payload.text), "" si le payload n'en porte pas. */
    texte: string;
    /** Indicateur d'image : une ref transmissible, ou un rejet d'entrée nommé
     *  (règle 9). Absent si le payload ne porte pas d'image. */
    image?: { ref: string } | { error: string; detail?: string };
  };
}

export declare function bulleTrafic(
  env: BusEnvelope,
  direction: "emission" | "reception",
  fromNom: string,
  toNom: string,
  opts?: { saboteCorps?: boolean },
): PeerBubble;

/** Capte un bus.message dans le fil : bulle "emission" chez `from`, bulle
 *  "reception" chez `to` (ou émission seule chez `from` pour la diffusion
 *  to:"*"). Retourne le prochain record `messages`, ou la MÊME référence si rien
 *  ne change (sabotage, garde from/to inconnu, ou dédup sur env.id). `sabote` =
 *  falsification règle 9 (rien capté) ; `saboteCorps` = falsification règle 9
 *  (bulle sans corps malgré un payload réel). */
export declare function capterTrafic(
  messages: Record<string, ChatMessage[]>,
  agents: Record<string, { name?: string }>,
  env: BusEnvelope | null | undefined,
  opts?: { sabote?: boolean; saboteCorps?: boolean },
): Record<string, ChatMessage[]>;
