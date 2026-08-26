// Types de la projection du trafic AGENT->AGENT dans le fil (Lot 7). Module en
// .mjs pour rester chargeable par node (vecteur trafic-fil.test.mjs) ET par le
// front. Même patron que chat-inbound.mjs / fil-enrichi.mjs.

import type { ChatMessage } from "../hooks/useRoster";

/** Enveloppe d'un event bus.message telle qu'elle arrive du moteur (agentHost).
 *  Elle ne porte PAS de corps de texte. */
export interface BusEnvelope {
  id: string;
  ts: string;
  from: string;
  to: string;
  type: string;
  reply_to?: string | null;
}

/** Bulle "peer" : trafic agent->agent projeté dans le fil. Assignable à
 *  ChatMessage (role "peer", champ `peer`). `text` est vide - l'enveloppe bus
 *  ne transporte aucun corps, on n'en fabrique pas. */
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
  };
}

export declare function bulleTrafic(
  env: BusEnvelope,
  direction: "emission" | "reception",
  fromNom: string,
  toNom: string,
): PeerBubble;

/** Capte un bus.message dans le fil : bulle "emission" chez `from`, bulle
 *  "reception" chez `to`. Retourne le prochain record `messages`, ou la MÊME
 *  référence si rien ne change (sabotage, garde from/to inconnu, ou dédup sur
 *  env.id). `sabote` injecté = falsification règle 9 (rien capté). */
export declare function capterTrafic(
  messages: Record<string, ChatMessage[]>,
  agents: Record<string, { name?: string }>,
  env: BusEnvelope | null | undefined,
  opts?: { sabote?: boolean },
): Record<string, ChatMessage[]>;
