// Client API Telegram a transport INJECTABLE.
//
// En test, on injecte un transport mock : aucun octet ne part vers
// api.telegram.org. C'est structurel, pas une convention - le connecteur ne
// construit jamais d'URL lui-meme, il passe par ce module.

import crypto from "node:crypto";

export const TELEGRAM_BASE = "https://api.telegram.org";

/** Plafond d'une photo televersee en multipart/form-data, impose par l'API
 *  Telegram (doc officielle, section "Sending files" : 10 Mo pour une photo,
 *  50 Mo pour les autres fichiers ; consultee le 09/09/2026 via context7,
 *  source /websites/core_telegram_bots_api). Au-dela, l'API refuse. */
export const MAX_PHOTO_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Plafond d'un FICHIER televerse en multipart, impose par la meme source :
 *  50 Mo hors photo. Cinq fois le plafond photo, parce qu'une photo passe par
 *  un pipeline de compression et pas un document. */
export const MAX_DOCUMENT_UPLOAD_BYTES = 50 * 1024 * 1024;

/** Empreinte non reversible d'un token : sert d'identifiant de canal et de
 *  cle de verrou. On ne journalise JAMAIS le token lui-meme. */
export function tokenHash(token) {
  return crypto.createHash("sha256").update(token).digest("hex").slice(0, 16);
}

export class TelegramApi {
  /**
   * @param {string} token
   * @param {(method: string, params: object) => Promise<object>} [transport]
   *   transport personnalise (mock en test). Par defaut : HTTP reel.
   */
  constructor(token, transport, fileTransport, uploadTransport) {
    this.token = token;
    this.hash = tokenHash(token);
    this.transport = transport ?? this.#httpTransport.bind(this);
    // Transport d'ENVOI de fichier (D2, 09/09). Troisieme transport et non une
    // option du premier : `#httpTransport` poste du JSON, or televerser une
    // photo exige un corps multipart/form-data. Injectable comme les deux
    // autres -> les vecteurs verifient l'envoi d'image sans reseau.
    this.uploadTransport = uploadTransport ?? this.#httpUploadTransport.bind(this);
    // Transport SEPARE pour le telechargement de fichiers : l'API fichier de
    // Telegram vit sur une autre URL (/file/bot<token>/<path>) et rend des
    // octets bruts, pas du JSON. Injectable comme `transport` -> en test on
    // sert un OGG fixture, zero reseau (on garde la propriete de test:telegram).
    this.fileTransport = fileTransport ?? this.#httpFileTransport.bind(this);
  }

  async #httpTransport(method, params, { signal } = {}) {
    const res = await fetch(`${TELEGRAM_BASE}/bot${this.token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(params),
      signal,
    });
    const body = await res.json();
    if (!body.ok) {
      const err = new Error(body.description || `telegram ${method} echec`);
      err.code = body.error_code;
      throw err;
    }
    return body.result;
  }

  call(method, params = {}, opts = {}) {
    // opts (signal d'abandon) voyage HORS des params : il ne doit jamais
    // finir dans le corps JSON envoye a l'API. Les transports mock ignorent
    // ce troisieme argument.
    return this.transport(method, params, opts);
  }

  async #httpFileTransport(filePath, { signal } = {}) {
    const res = await fetch(`${TELEGRAM_BASE}/file/bot${this.token}/${filePath}`, {
      signal,
    });
    if (!res.ok) {
      const err = new Error(`telegram download ${filePath}: HTTP ${res.status}`);
      err.code = res.status;
      throw err;
    }
    return new Uint8Array(await res.arrayBuffer());
  }

  /**
   * Televerse un fichier vers une methode Telegram (corps multipart/form-data).
   * `fichier` : { champ, bytes, filename, mimeType } ; `params` : les champs
   * scalaires. On n'ecrit PAS le multipart a la main : FormData/Blob natifs de
   * Node 22 le font, et fetch pose lui-meme la frontiere.
   */
  async #httpUploadTransport(method, params, fichier, { signal } = {}) {
    const form = new FormData();
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined || v === null) continue;
      form.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
    }
    form.append(
      fichier.champ,
      new Blob([fichier.bytes], { type: fichier.mimeType }),
      fichier.filename
    );
    const res = await fetch(`${TELEGRAM_BASE}/bot${this.token}/${method}`, {
      method: "POST",
      body: form,
      signal,
    });
    const body = await res.json();
    if (!body.ok) {
      const err = new Error(body.description || `telegram ${method} echec`);
      err.code = body.error_code;
      throw err;
    }
    return body.result;
  }

  /**
   * Envoie une PHOTO. Le plafond de 10 Mo est celui de l'API pour un
   * multipart/form-data (doc officielle "Sending files") : au-dela, Telegram
   * refuse. On le verifie ICI, avant le reseau, pour rendre une raison lisible
   * plutot qu'un HTTP 413 opaque - et pour que l'appelant puisse le DIRE au
   * lieu de tracer un envoi qui n'a pas eu lieu.
   */
  sendPhoto({ chatId, bytes, filename = "capture.png", mimeType = "image/png", caption, replyToMessageId }) {
    if (bytes.length > MAX_PHOTO_UPLOAD_BYTES) {
      return Promise.reject(
        new Error(
          `photo trop lourde pour Telegram : ${bytes.length} octets > ${MAX_PHOTO_UPLOAD_BYTES} (plafond multipart de l'API)`
        )
      );
    }
    return this.uploadTransport(
      "sendPhoto",
      {
        chat_id: chatId,
        ...(caption ? { caption } : {}),
        // Meme arbitrage que sendMessage : citer est un confort, livrer est
        // l'objectif. Sans allow_sending_without_reply, un message d'origine
        // disparu ferait echouer TOUT l'envoi de la photo.
        ...(replyToMessageId
          ? { reply_to_message_id: replyToMessageId, allow_sending_without_reply: true }
          : {}),
      },
      { champ: "photo", bytes, filename, mimeType }
    );
  }

  /**
   * Envoie un FICHIER quelconque (PDF, markdown, code, archive, video...). Le
   * plafond de 50 Mo est celui de l'API pour un multipart/form-data hors photo
   * (doc officielle "Sending files") - cinq fois celui d'une photo, parce qu'une
   * photo passe par un pipeline de compression et pas un document.
   *
   * Verifie AVANT le reseau, comme sendPhoto : une raison lisible vaut mieux
   * qu'un HTTP 413 opaque, et l'appelant peut le DIRE au lieu de tracer un envoi
   * qui n'a pas eu lieu.
   */
  sendDocument({ chatId, bytes, filename = "fichier", mimeType = "application/octet-stream", caption, replyToMessageId }) {
    if (bytes.length > MAX_DOCUMENT_UPLOAD_BYTES) {
      return Promise.reject(
        new Error(
          `fichier trop lourd pour Telegram : ${bytes.length} octets > ${MAX_DOCUMENT_UPLOAD_BYTES} (plafond multipart de l'API)`
        )
      );
    }
    return this.uploadTransport(
      "sendDocument",
      {
        chat_id: chatId,
        ...(caption ? { caption } : {}),
        ...(replyToMessageId
          ? { reply_to_message_id: replyToMessageId, allow_sending_without_reply: true }
          : {}),
      },
      { champ: "document", bytes, filename, mimeType }
    );
  }

  /** Metadata fichier (dont file_path a passer a downloadFile). Methode JSON. */
  getFile(fileId) {
    return this.call("getFile", { file_id: fileId });
  }

  /** Telecharge les octets d'un fichier (transport fichier injectable). */
  downloadFile(filePath, opts = {}) {
    return this.fileTransport(filePath, opts);
  }

  getMe() {
    return this.call("getMe");
  }

  /**
   * Nom d'AFFICHAGE du bot (le first_name vu dans Telegram), editable a tout
   * moment. A ne pas confondre avec le @username, fige a vie des la creation :
   * setMyName ne touche QUE le nom d'affichage. `languageCode` optionnel cible
   * une locale ; absent, c'est le nom par defaut, toutes langues.
   */
  setMyName({ name, languageCode } = {}) {
    return this.call("setMyName", {
      name,
      ...(languageCode ? { language_code: languageCode } : {}),
    });
  }

  // ---- Managed Bots (Bot API 9.6) ----
  // CONTRAT PROUVE LIVE le 28/08 contre le vrai Telegram (script de preuve
  // one-shot, hors depot) : le param `user_id` de getManagedBotToken est l'id du
  // BOT ENFANT (managed_bot.bot.id de l'update), PAS l'id humain - contre-intuitif,
  // etabli par la mesure (regle 13). Le manager recoit l'id via un update
  // `managed_bot` (allowed_updates doit inclure "managed_bot").

  /** Recupere le token complet d'un bot GERE. `userId` = id du bot enfant. */
  getManagedBotToken({ userId } = {}) {
    return this.call("getManagedBotToken", { user_id: userId });
  }

  /** Fait tourner (revoque + regenere) le token d'un bot gere. Meme `userId`. */
  replaceManagedBotToken({ userId } = {}) {
    return this.call("replaceManagedBotToken", { user_id: userId });
  }

  getUpdates({
    offset,
    timeout = 25,
    allowedUpdates = ["message", "callback_query"],
    signal,
  }) {
    return this.call(
      "getUpdates",
      {
        offset,
        timeout,
        allowed_updates: allowedUpdates,
      },
      { signal }
    );
  }

  sendMessage({ chatId, text, replyToMessageId, inlineKeyboard }) {
    return this.call("sendMessage", {
      chat_id: chatId,
      text,
      // Citer le message d'origine est un CONFORT ; delivrer la reponse est
      // l'objectif. Sans `allow_sending_without_reply`, Telegram REFUSE tout
      // l'envoi quand le message cite n'existe plus (supprime, historique
      // vide, message trop ancien) - on perdrait la reponse pour une
      // fioriture de presentation. On degrade donc le fil, jamais la
      // livraison.
      ...(replyToMessageId
        ? { reply_to_message_id: replyToMessageId, allow_sending_without_reply: true }
        : {}),
      ...(inlineKeyboard
        ? { reply_markup: { inline_keyboard: inlineKeyboard } }
        : {}),
    });
  }

  /** `inlineKeyboard: null` retire explicitement le clavier (anti bouton fantome). */
  editMessageText({ chatId, messageId, text, inlineKeyboard }) {
    return this.call("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text,
      reply_markup: { inline_keyboard: inlineKeyboard ?? [] },
    });
  }

  /** Acquitte un tap : sans cela le client Telegram tourne indefiniment. */
  answerCallbackQuery({ callbackQueryId, text, showAlert = false }) {
    return this.call("answerCallbackQuery", {
      callback_query_id: callbackQueryId,
      ...(text ? { text } : {}),
      show_alert: showAlert,
    });
  }

  setMessageReaction({ chatId, messageId, emoji }) {
    return this.call("setMessageReaction", {
      chat_id: chatId,
      message_id: messageId,
      reaction: emoji ? [{ type: "emoji", emoji }] : [],
    });
  }
}

/** Extrait les metadata de pieces jointes (V1 : PAS de getFile, metadata seule). */
export function extractAttachments(message) {
  const out = [];
  if (Array.isArray(message.photo) && message.photo.length) {
    const biggest = message.photo[message.photo.length - 1];
    out.push({
      kind: "photo",
      file_id: biggest.file_id,
      mime: "image/jpeg",
      size: biggest.file_size ?? null,
      name: null,
    });
  }
  for (const [kind, field] of [
    ["document", message.document],
    ["voice", message.voice],
    ["audio", message.audio],
    ["video", message.video],
  ]) {
    if (field) {
      out.push({
        kind,
        file_id: field.file_id,
        mime: field.mime_type ?? null,
        size: field.file_size ?? null,
        name: field.file_name ?? null,
      });
    }
  }
  return out;
}
