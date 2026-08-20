// Types des helpers de projection des messages entrants de canal. Module en
// .mjs pour rester chargeable par node (vecteurs) ET par le front. Meme patron
// que status-agent.mjs, arbitrage.mjs, etat-ordre.mjs.

export interface InboundParams {
  agent: string;
  key: string;
  kind?: "text" | "voice" | "photo";
  text?: string;
  at: string;
  via: string;
}

export interface InboundUpdateParams {
  agent?: string;
  key: string;
  transcription?: {
    state: "pending" | "done" | "error";
    text?: string;
    model?: string | null;
    corrections?: unknown[];
    error?: string;
  };
  media?: { state: "pending" | "ready" | "error"; dataUri?: string };
}

/** Forme d'une bulle entrante. Assignable a ChatMessage (champs entrants
 *  optionnels du cote de ChatMessage). */
export interface InboundBubble {
  role: "user";
  text: string;
  done: boolean;
  at: string;
  kind: "text" | "voice" | "photo";
  source: { channel: "telegram"; via: string };
  key: string;
  transcription?: { state: "pending" | "done" | "error"; text?: string; model?: string | null; corrections?: unknown[]; error?: string };
  media?: { state: "pending" | "ready" | "error"; dataUri?: string };
}

export declare function inboundBubble(p: InboundParams): InboundBubble;

/** Generique : preserve le type des messages du fil. Cle absente = liste rendue
 *  telle quelle. */
export declare function mergeInboundUpdate<T extends { key?: string }>(
  list: T[],
  p: InboundUpdateParams,
): T[];
