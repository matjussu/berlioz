// Connecteur Telegram : pont entre un bot et UN agent, via le bus persistant.
// Possede par le supervisor (1 token = 1 poller, verrou par token_hash).
//
// Etat sur disque, dans <workspace>/connectors/tg-<nom>/ :
//   connector.json  {slug, agent, token_hash, bot, emoji_vu}
//   token           le token, chmod 600 (best-effort, sans equivalent Windows)
//   offset.json     {offset} - avance APRES publication sur le bus
//   allowlist.json  {chats: {<chat_id>: {name, paired_at}}, pending: {...}}
//   sent.jsonl      trace d'envoi outbound (anti-duplication, T3bis)
//   bus/inbox.jsonl bus/outbox.jsonl bus/cursor.json (consommateur du bus)

import fs from "node:fs";
import path from "node:path";
import { TelegramApi, extractAttachments } from "./api.mjs";
import { deterministicId, makeEnvelope } from "../bus.mjs";

export class TelegramConnector {
  /**
   * @param {object} opts
   * @param {string} opts.dir dossier du connecteur
   * @param {string} opts.slug pseudo-slug bus, ex "tg:jarvis"
   * @param {string} opts.agent slug de l'agent destinataire
   * @param {TelegramApi} opts.api client (mock en test)
   * @param {import('../bus.mjs').Bus} opts.bus
   * @param {(evt: string, params: object) => void} opts.emit
   */
  constructor({ dir, slug, agent, api, bus, emit }) {
    this.dir = dir;
    this.slug = slug;
    this.agent = agent;
    this.api = api;
    this.bus = bus;
    this.emit = emit ?? (() => {});
    this.running = false;
    this.consecutiveErrors = 0;
    this.restarts = 0;
    this.lastHeartbeat = null;
  }

  // ---------- etat persiste ----------

  #file(name) {
    return path.join(this.dir, name);
  }

  #readJson(name, fallback) {
    const p = this.#file(name);
    if (!fs.existsSync(p)) return fallback;
    return JSON.parse(fs.readFileSync(p, "utf8"));
  }

  #writeJson(name, data) {
    fs.writeFileSync(this.#file(name), JSON.stringify(data, null, 2) + "\n");
  }

  get offset() {
    return this.#readJson("offset.json", { offset: 0 }).offset;
  }

  setOffset(offset) {
    this.#writeJson("offset.json", { offset });
  }

  get allowlist() {
    return this.#readJson("allowlist.json", { chats: {}, pending: {} });
  }

  isPaired(chatId) {
    return Boolean(this.allowlist.chats[String(chatId)]);
  }

  approvePairing(chatId) {
    const list = this.allowlist;
    const key = String(chatId);
    const pending = list.pending[key];
    list.chats[key] = {
      name: pending?.name ?? null,
      paired_at: new Date().toISOString(),
    };
    delete list.pending[key];
    this.#writeJson("allowlist.json", list);
    return list.chats[key];
  }

  #addPending(chatId, name) {
    const list = this.allowlist;
    const key = String(chatId);
    if (list.chats[key] || list.pending[key]) return false;
    list.pending[key] = { name, first_seen: new Date().toISOString() };
    this.#writeJson("allowlist.json", list);
    return true;
  }

  // ---------- inbound ----------

  /**
   * Traite un lot d'updates. ORDRE OBLIGATOIRE (spec v0.1) :
   * publier sur le bus (persistance) PUIS avancer l'offset. L'inverse serait
   * de l'at-most-once : un crash entre les deux perdrait le message.
   */
  handleUpdates(updates) {
    let delivered = 0;
    for (const update of updates) {
      const message = update.message;
      if (!message) {
        this.setOffset(update.update_id + 1);
        continue;
      }
      const chatId = message.chat?.id;

      // PAIRING : un chat inconnu ne peut RIEN declencher. On avance quand
      // meme l'offset : l'update est traite (en demande de pairing), il ne
      // doit pas etre rejoue en boucle.
      if (!this.isPaired(chatId)) {
        const name =
          message.chat?.title ||
          [message.from?.first_name, message.from?.last_name]
            .filter(Boolean)
            .join(" ") ||
          message.from?.username ||
          null;
        if (this.#addPending(chatId, name)) {
          this.emit("channel.pairing-request", {
            connector: this.slug,
            chat_id: chatId,
            name,
          });
        }
        this.setOffset(update.update_id + 1);
        continue;
      }

      const envelope = makeEnvelope({
        // id DETERMINISTE : un rejeu du meme update produit le meme id, donc
        // le dedup du consommateur le reconnait (T4).
        id: deterministicId("telegram", this.api.hash, String(update.update_id)),
        from: this.slug,
        to: this.agent,
        type: "channel-in",
        payload: {
          channel: "telegram",
          channel_id: this.api.hash,
          chat_id: chatId,
          message_id: message.message_id,
          user: {
            id: message.from?.id ?? null,
            username: message.from?.username ?? null,
            name:
              [message.from?.first_name, message.from?.last_name]
                .filter(Boolean)
                .join(" ") || null,
          },
          ts_channel: message.date
            ? new Date(message.date * 1000).toISOString()
            : null,
          text: message.text ?? message.caption ?? "",
          attachments: extractAttachments(message),
          reply_to_message_id: message.reply_to_message?.message_id ?? null,
        },
      });

      // 1. PUBLISH (persistance inbox agent) ...
      this.bus.publish(envelope);
      delivered++;
      // 2. ... PUIS offset.
      this.setOffset(update.update_id + 1);
    }
    return delivered;
  }

  /** Reaction "vu" : posee a l'ACK D'INJECTION du channel-in (T6). */
  async onInjected(envelope) {
    if (envelope.type !== "channel-in") return;
    const cfg = this.#readJson("connector.json", {});
    const emoji = cfg.emoji_vu ?? "\u{1F440}";
    try {
      await this.api.setMessageReaction({
        chatId: envelope.payload.chat_id,
        messageId: envelope.payload.message_id,
        emoji,
      });
      this.emit("channel.reaction", {
        connector: this.slug,
        message_id: envelope.payload.message_id,
        emoji,
      });
    } catch (e) {
      this.emit("channel.error", {
        connector: this.slug,
        stage: "reaction",
        message: String(e?.message || e),
      });
    }
  }

  // ---------- outbound ----------

  /** Trace d'envoi persistee : permet de detecter un doublon apres crash. */
  #sentIds() {
    const p = this.#file("sent.jsonl");
    if (!fs.existsSync(p)) return new Map();
    const map = new Map();
    for (const line of fs.readFileSync(p, "utf8").split("\n")) {
      if (!line.trim()) continue;
      const rec = JSON.parse(line);
      map.set(rec.envelope_id, rec);
    }
    return map;
  }

  #trace(rec) {
    fs.appendFileSync(this.#file("sent.jsonl"), JSON.stringify(rec) + "\n");
  }

  /**
   * Consomme un channel-out. At-least-once + sendMessage non idempotent =
   * fenetre de duplication incompressible. On la MINIMISE en tracant
   * l'intention AVANT l'appel : au restart, une intention sans confirmation
   * est rejouee au plus une fois et marquee comme doublon possible (T3bis).
   */
  async deliverOut(envelope) {
    const seen = this.#sentIds().get(envelope.id);
    if (seen?.status === "sent") {
      this.emit("channel.duplicate-skipped", {
        connector: this.slug,
        envelope_id: envelope.id,
      });
      return { skipped: true };
    }
    const p = envelope.payload;
    const attempt = seen ? (seen.attempts ?? 1) + 1 : 1;
    this.#trace({
      envelope_id: envelope.id,
      status: "sending",
      attempts: attempt,
      ts: new Date().toISOString(),
    });

    let result;
    if (p.action === "reaction") {
      result = await this.api.setMessageReaction({
        chatId: p.chat_id,
        messageId: p.target_message_id,
        emoji: p.emoji,
      });
    } else if (p.action === "edit") {
      result = await this.api.editMessageText({
        chatId: p.chat_id,
        messageId: p.target_message_id,
        text: p.text,
      });
    } else {
      result = await this.api.sendMessage({
        chatId: p.chat_id,
        text: p.text,
        replyToMessageId: p.reply_to_message_id,
      });
    }

    this.#trace({
      envelope_id: envelope.id,
      status: "sent",
      attempts: attempt,
      possible_duplicate: attempt > 1,
      telegram_message_id: result?.message_id ?? null,
      ts: new Date().toISOString(),
    });
    if (attempt > 1) {
      this.emit("channel.possible-duplicate", {
        connector: this.slug,
        envelope_id: envelope.id,
        attempts: attempt,
      });
    }
    // ack bus seulement apres envoi confirme
    this.bus.ack(this.slug, envelope.id);
    return { sent: true, attempts: attempt };
  }

  // ---------- boucle de polling / sante ----------

  async pollOnce() {
    try {
      const updates = await this.api.getUpdates({ offset: this.offset });
      this.consecutiveErrors = 0;
      this.lastHeartbeat = new Date().toISOString();
      const n = this.handleUpdates(updates ?? []);
      this.emit("channel.heartbeat", {
        connector: this.slug,
        ts: this.lastHeartbeat,
        delivered: n,
      });
      return n;
    } catch (e) {
      this.consecutiveErrors++;
      if (e.code === 409) {
        // 409 = un AUTRE process fait getUpdates sur ce token. Diagnostic
        // explicite, pas de bouton kill : le concurrent peut tourner sur une
        // autre machine, on ne peut pas le tuer de maniere fiable.
        this.emit("channel.conflict", {
          connector: this.slug,
          message:
            "Un autre process interroge ce bot (peut-etre sur une autre machine). " +
            "Arretez-le manuellement : Roster ne peut pas le tuer a distance.",
        });
      } else {
        this.emit("channel.error", {
          connector: this.slug,
          stage: "poll",
          message: String(e?.message || e),
        });
      }
      throw e;
    }
  }

  async start() {
    this.running = true;
    while (this.running) {
      try {
        await this.pollOnce();
      } catch {
        if (this.consecutiveErrors >= 3) {
          this.emit("channel.down", {
            connector: this.slug,
            errors: this.consecutiveErrors,
          });
          this.running = false;
          return;
        }
        await new Promise((r) => setTimeout(r, 1000 * this.consecutiveErrors));
      }
    }
  }

  stop() {
    this.running = false;
  }
}
