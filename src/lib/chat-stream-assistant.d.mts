// Types du helper de materialisation du texte assistant COMPLET dans le fil.
// Module en .mjs pour rester chargeable par node (vecteurs) ET par le front.
// Meme patron que chat-inbound.mjs / chat-consigne.mjs.

/** Payload SDK "assistant" (sous-ensemble lu ici : les blocs de contenu). */
export interface AssistantStreamPayload {
  message?: {
    content?: { type: string; text?: string; name?: string; id?: string; tool_use_id?: string }[];
  };
}

/** Bulle assistant creee. Assignable a ChatMessage (ses autres champs sont
 *  tous optionnels), donc utilisable telle quelle dans la liste du fil. */
export interface AssistantBubble {
  role: "assistant";
  text: string;
  done: boolean;
  at: string;
}

/**
 * Rend la NOUVELLE liste (avec la bulle du texte assistant complet ajoutee), ou
 * null si rien a faire : pas de texte, deja rendu par les deltas (anti-double-
 * comptage), ou levier `assistant-complet-ignore` actif.
 */
export declare function materialiserTexteAssistant<T>(
  list: T[],
  payload: AssistantStreamPayload,
  opts?: { sabote?: boolean },
): (T | AssistantBubble)[] | null;
