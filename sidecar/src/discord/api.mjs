// Client Discord a transport INJECTABLE (meme principe que Telegram : en
// test, aucun octet ne part vers discord.com).
//
// Deux surfaces, volontairement distinctes car leurs garanties different :
//   - GATEWAY (WebSocket) : temps reel. Resume rejoue les evenements
//     manques ; une invalidation de session les PERD.
//   - REST : rattrapage. GET /channels/{id}/messages?after={id} pagine par
//     100 et permet de combler le trou apres une invalidation.
// Mesure documentaire du 20/07 (voir STATUS de l'ordre) - non confirmee
// experimentalement faute de bot de test.

import crypto from "node:crypto";

export const DISCORD_API = "https://discord.com/api/v10";

/** Empreinte non reversible du token : identifiant de canal et cle de verrou. */
export function tokenHash(token) {
  return crypto.createHash("sha256").update(token).digest("hex").slice(0, 16);
}

export class DiscordApi {
  /**
   * @param {string} token
   * @param {(route: string, params: object) => Promise<object>} [transport]
   */
  constructor(token, transport) {
    this.token = token;
    this.hash = tokenHash(token);
    this.transport = transport ?? this.#httpTransport.bind(this);
  }

  async #httpTransport(route, params) {
    const { method = "GET", path: p, body, query } = params;
    const url = new URL(DISCORD_API + p);
    for (const [k, v] of Object.entries(query ?? {})) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
    const res = await fetch(url, {
      method,
      headers: {
        authorization: `Bot ${this.token}`,
        "content-type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) {
      const err = new Error(`discord ${route} ${res.status}`);
      err.code = res.status;
      throw err;
    }
    return res.status === 204 ? null : res.json();
  }

  call(route, params) {
    return this.transport(route, params);
  }

  /** Identite du bot : equivalent du getMe Telegram, preuve que le token vit. */
  getMe() {
    return this.call("getMe", { path: "/users/@me" });
  }

  /**
   * RATTRAPAGE apres invalidation de gateway. Pagine par 100 maximum.
   * Exige la permission READ_MESSAGE_HISTORY : sans elle, l'API repond une
   * liste VIDE plutot qu'une erreur - un echec silencieux, donc a traiter
   * explicitement par l'appelant.
   */
  getMessagesAfter({ channelId, afterMessageId, limit = 100 }) {
    return this.call("getMessages", {
      path: `/channels/${channelId}/messages`,
      query: { after: afterMessageId, limit: Math.min(limit, 100) },
    });
  }

  createMessage({ channelId, content, components, messageReference }) {
    return this.call("createMessage", {
      method: "POST",
      path: `/channels/${channelId}/messages`,
      body: {
        content,
        ...(components ? { components } : {}),
        ...(messageReference
          ? { message_reference: { message_id: messageReference } }
          : {}),
      },
    });
  }

  editMessage({ channelId, messageId, content, components }) {
    return this.call("editMessage", {
      method: "PATCH",
      path: `/channels/${channelId}/messages/${messageId}`,
      body: { content, components: components ?? [] },
    });
  }

  /** Acquitte un clic de bouton : sans cela le client affiche un echec. */
  respondToInteraction({ interactionId, token, content, ephemeral = true }) {
    return this.call("interactionCallback", {
      method: "POST",
      path: `/interactions/${interactionId}/${token}/callback`,
      body: {
        type: 4, // CHANNEL_MESSAGE_WITH_SOURCE
        data: { content, ...(ephemeral ? { flags: 64 } : {}) },
      },
    });
  }

  addReaction({ channelId, messageId, emoji }) {
    return this.call("addReaction", {
      method: "PUT",
      path: `/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}/@me`,
    });
  }
}

/**
 * PERMISSIONS ET INTENTS MINIMAUX, a expliquer dans le guide : un bot
 * Discord trop permissif inquiete a juste titre.
 */
export const MINIMAL_ACCESS = {
  intents: [
    { name: "GUILDS", value: 1 << 0, why: "connaitre les salons du serveur" },
    { name: "GUILD_MESSAGES", value: 1 << 9, why: "recevoir les messages des salons" },
    {
      name: "MESSAGE_CONTENT",
      value: 1 << 15,
      why: "lire le TEXTE des messages (intent privilegie, a activer dans le portail)",
    },
  ],
  permissions: [
    { name: "VIEW_CHANNEL", why: "voir les salons ou l'agent travaille" },
    { name: "SEND_MESSAGES", why: "repondre" },
    {
      name: "READ_MESSAGE_HISTORY",
      why: "RATTRAPER les messages manques apres une coupure de gateway. Sans elle, l'API renvoie une liste vide sans erreur : la garantie de non-perte tombe silencieusement",
    },
    { name: "ADD_REACTIONS", why: "poser la reaction 'vu'" },
  ],
  notRequested: [
    "ADMINISTRATOR",
    "MANAGE_GUILD",
    "MANAGE_MESSAGES",
    "MENTION_EVERYONE",
    "BAN_MEMBERS",
    "KICK_MEMBERS",
  ],
};

export function intentsBitfield() {
  return MINIMAL_ACCESS.intents.reduce((acc, i) => acc | i.value, 0);
}
