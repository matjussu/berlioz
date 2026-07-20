// Connecteur Discord : un bot, un agent PAR SALON (modele idiomatique).
//
// Difference structurante avec Telegram, et elle porte sur la garantie
// centrale : Telegram redonne les updates depuis un offset, donc rien ne
// se perd tant qu'on ne l'avance pas. Discord utilise une gateway
// WebSocket ou le Resume rejoue les evenements manques, MAIS une
// invalidation de session (le cas courant) les PERD.
//
// D'ou le rattrapage REST : Roster memorise le dernier message traite PAR
// SALON ; si le Resume echoue, il rejoue l'historique depuis ce marqueur.
// L'id d'enveloppe etant deterministe, un rattrapage qui recouvre est sans
// consequence - les doublons sont reconnus.
//
// STATUT DE CETTE GARANTIE : ANNONCEE PAR LA DOC, NON MESUREE.
//
// Le comportement decrit ci-dessus (Resume rejoue / Invalid Session perd /
// REST rattrape) vient de la DOCUMENTATION Discord, pas d'une mesure : ce
// code n'a jamais parle a un vrai serveur Discord. Or le 20/07 au matin, la
// doc du SDK decrivait un `canUseTool` qui n'etait jamais invoque - une doc
// peut decrire une intention que le code ne tient pas.
//
// Dette explicite (actee avec Jarvis) : a mesurer le jour ou un bot de test
// existe. Jusque-la, ne pas presenter le rattrapage comme verifie, ni dans
// l'UI, ni dans un rapport, ni dans une spec.
//
// Portee HONNETE de la garantie, quand elle sera confirmee (a dire dans
// l'UI, pas a masquer) : le rattrapage porte sur les MESSAGES et exige
// READ_MESSAGE_HISTORY. Les evenements non-message survenus pendant le trou
// (reactions, editions) ne sont pas rattrapes.

import fs from "node:fs";
import path from "node:path";
import { ChannelState, ensureChannelDir, UNROUTED } from "../channels/core.mjs";
import { deterministicId, makeEnvelope } from "../bus.mjs";
import { sabotaged } from "../sabotage.mjs";

export class DiscordConnector {
  constructor({ dir, slug, api, bus, emit, onDecision }) {
    this.dir = ensureChannelDir(dir);
    this.slug = slug;
    this.api = api;
    this.bus = bus;
    this.emit = emit ?? (() => {});
    this.onDecision = onDecision ?? (() => ({ ok: false, error: "non cable" }));
    this.state = new ChannelState(dir);
    this.running = false;
    this.gateway = { sessionId: null, seq: null, resumeUrl: null };
  }

  // ---------- marqueurs par salon (pour le rattrapage) ----------

  get marks() {
    return this.state.readJson("marks.json", { last_message_id: {} });
  }

  markSeen(channelId, messageId) {
    const m = this.marks;
    const prev = m.last_message_id[String(channelId)];
    // les ids Discord sont des snowflakes croissants : on ne recule jamais
    if (!prev || BigInt(messageId) > BigInt(prev)) {
      m.last_message_id[String(channelId)] = String(messageId);
      this.state.writeJson("marks.json", m);
    }
  }

  lastSeen(channelId) {
    return this.marks.last_message_id[String(channelId)] ?? null;
  }

  // ---------- inbound ----------

  /**
   * Traite un MESSAGE_CREATE. Ordre obligatoire, identique a Telegram :
   * publier sur le bus (persistance) PUIS avancer le marqueur. L'inverse
   * serait de l'at-most-once.
   */
  handleMessage(msg) {
    const channelId = msg.channel_id;
    const authorId = msg.author?.id;
    if (msg.author?.bot) return { ignored: "message de bot" };

    // PAIRING : un salon inconnu ne declenche rien
    if (!this.state.isPaired(channelId)) {
      if (
        this.state.addPending(channelId, {
          name: msg.channel_name ?? null,
          userId: authorId,
        })
      ) {
        this.emit("channel.pairing-request", {
          connector: this.slug,
          conversation_id: channelId,
          name: msg.channel_name ?? null,
        });
      }
      this.markSeen(channelId, msg.id);
      return { pending_pairing: true };
    }

    // ROUTAGE : regle de salon, sinon defaut DECLARE, sinon non route.
    const resolved = sabotaged("discord-route-guess")
      ? { agent: this.#firstKnownAgent(), reason: "DEVINETTE" }
      : this.state.resolveAgent(channelId);

    if (!resolved.agent || resolved.agent === UNROUTED) {
      this.emit("channel.unrouted", {
        connector: this.slug,
        conversation_id: channelId,
        message_id: msg.id,
        reason: resolved.reason,
        hint:
          "Ce salon n'a ni regle ni agent par defaut declare. Le message est " +
          "conserve et n'a ete livre a aucun agent.",
      });
      this.#recordUnrouted(msg);
      this.markSeen(channelId, msg.id);
      return { unrouted: true };
    }

    const envelope = makeEnvelope({
      // id DETERMINISTE derive de l'id de message Discord : un rattrapage
      // REST qui recouvre produit le meme id, donc le dedup le reconnait.
      id: deterministicId("discord", this.api.hash, String(msg.id)),
      from: this.slug,
      to: resolved.agent,
      type: "channel-in",
      payload: {
        channel: "discord",
        channel_id: this.api.hash,
        chat_id: channelId,
        conversation_id: channelId, // CONTRACT v0.3 : salon ou thread
        message_id: msg.id,
        user: {
          id: authorId ?? null,
          username: msg.author?.username ?? null,
          name: msg.author?.global_name ?? msg.author?.username ?? null,
        },
        ts_channel: msg.timestamp ?? null,
        text: msg.content ?? "",
        attachments: (msg.attachments ?? []).map((a) => ({
          kind: "file",
          file_id: a.id,
          mime: a.content_type ?? null,
          size: a.size ?? null,
          name: a.filename ?? null,
        })),
        reply_to_message_id: msg.referenced_message?.id ?? null,
      },
    });

    // 1. PUBLISH ... 2. PUIS marqueur.
    this.bus.publish(envelope);
    if (process.env.ROSTER_CRASH_AFTER === "between") process.exit(99);
    this.markSeen(channelId, msg.id);
    return { delivered: true, agent: resolved.agent, reason: resolved.reason };
  }

  #firstKnownAgent() {
    // utilise UNIQUEMENT par le sabotage : deduire un destinataire sans
    // declaration est exactement ce que le CONTRACT interdit.
    const r = this.state.routes;
    return Object.values(r.rules)[0] ?? r.default_agent ?? null;
  }

  #recordUnrouted(msg) {
    fs.appendFileSync(
      path.join(this.dir, "unrouted.jsonl"),
      JSON.stringify({
        conversation_id: msg.channel_id,
        message_id: msg.id,
        text: msg.content ?? "",
        at: new Date().toISOString(),
      }) + "\n"
    );
  }

  unroutedMessages() {
    const p = path.join(this.dir, "unrouted.jsonl");
    if (!fs.existsSync(p)) return [];
    return fs
      .readFileSync(p, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  }

  // ---------- gateway ----------

  onGatewayEvent(evt) {
    if (typeof evt.s === "number") this.gateway.seq = evt.s;
    if (evt.t === "READY") {
      this.gateway.sessionId = evt.d?.session_id ?? null;
      this.gateway.resumeUrl = evt.d?.resume_gateway_url ?? null;
      this.emit("channel.gateway-ready", {
        connector: this.slug,
        session_id: this.gateway.sessionId,
      });
      return { ready: true };
    }
    if (evt.t === "RESUMED") {
      this.emit("channel.gateway-resumed", { connector: this.slug });
      return { resumed: true };
    }
    if (evt.t === "MESSAGE_CREATE") return this.handleMessage(evt.d);
    if (evt.t === "INTERACTION_CREATE") return this.handleInteraction(evt.d);
    return { ignored: evt.t };
  }

  /**
   * Session invalidee : le Resume est impossible, les evenements du trou
   * sont PERDUS cote gateway. On les rattrape par REST, salon par salon,
   * depuis le dernier message vu.
   */
  async recoverAfterInvalidSession() {
    const paired = Object.keys(this.state.allowlist.conversations);
    let recovered = 0;
    let sansMarqueur = 0;
    for (const channelId of paired) {
      const after = this.lastSeen(channelId);
      if (!after) {
        // rien a rattraper : on n'a jamais rien vu dans ce salon
        sansMarqueur++;
        continue;
      }
      let cursor = after;
      for (;;) {
        let batch;
        try {
          batch = await this.api.getMessagesAfter({
            channelId,
            afterMessageId: cursor,
          });
        } catch (e) {
          this.emit("channel.error", {
            connector: this.slug,
            stage: "recover",
            message: String(e?.message || e),
          });
          break;
        }
        if (!batch || batch.length === 0) break;
        // l'API renvoie du plus recent au plus ancien : on remonte le temps
        const chrono = [...batch].reverse();
        for (const m of chrono) {
          const r = this.handleMessage(m);
          if (r.delivered) recovered++;
          cursor = m.id;
        }
        if (batch.length < 100) break;
      }
    }
    this.emit("channel.recovered", {
      connector: this.slug,
      recovered,
      channels_without_marker: sansMarqueur,
      note:
        "Rattrapage REST apres invalidation de session. Porte sur les MESSAGES " +
        "et exige READ_MESSAGE_HISTORY ; les evenements non-message du trou " +
        "(reactions, editions) ne sont pas rattrapes.",
    });
    return { recovered, channels_without_marker: sansMarqueur };
  }

  // ---------- approbations (boutons Discord) ----------

  async handleInteraction(interaction) {
    const channelId = interaction.channel_id;
    const userId = interaction.member?.user?.id ?? interaction.user?.id;
    const customId = interaction.data?.custom_id;

    const refuse = async (message, incident) => {
      await this.api.respondToInteraction({
        interactionId: interaction.id,
        token: interaction.token,
        content: message,
      });
      if (incident) {
        this.emit("security.unauthorized-decision", {
          connector: this.slug,
          conversation_id: channelId,
          user_id: userId,
          reason: incident,
        });
      }
      return { rejected: true };
    };

    if (!this.state.isPaired(channelId))
      return refuse(
        "Ce salon n'est pas appaire a Roster.",
        "interaction depuis un salon non appaire"
      );
    // LIRE != DECIDER : etre dans le salon ne donne pas le droit d'approuver
    if (!this.state.isApprover(userId))
      return refuse(
        "Tu n'es pas autorise a approuver les actions de cet agent.",
        "utilisateur non approbateur (salon appaire)"
      );

    const m = /^(ap|dn|al):([0-9a-f]+)$/.exec(customId ?? "");
    if (!m) return refuse("Action inconnue.", null);
    const action = m[1] === "dn" ? "deny" : "approve";
    const scope = m[1] === "al" ? "always" : "once";
    const shortId = m[2];

    const pushed = this.state.readJson("pushed.json", {});
    const rec = pushed[shortId];
    if (!rec) return refuse("Demande introuvable ou deja traitee.", null);

    const res = await this.onDecision({
      approval_id: rec.approval_id,
      decision: action === "approve" ? "approved" : "denied",
      by: "discord",
      scope,
      note: `bouton de ${userId}`,
    });

    await this.api.respondToInteraction({
      interactionId: interaction.id,
      token: interaction.token,
      content: res.ok
        ? action === "approve"
          ? "Approuve."
          : "Refuse."
        : `Deja traitee (${res.error}).`,
    });
    // retire les boutons : pas de bouton fantome cliquable deux fois
    await this.api.editMessage({
      channelId: rec.channel_id,
      messageId: rec.message_id,
      content: `${rec.title}\n\n${action === "approve" ? "APPROUVE" : "REFUSE"} le ${new Date().toLocaleString("fr-FR")}`,
      components: [],
    });
    delete pushed[shortId];
    this.state.writeJson("pushed.json", pushed);
    return { decided: res.ok, decision: action };
  }

  async pushApproval(entry, { shortId, channelId }) {
    const sent = await this.api.createMessage({
      channelId,
      content: [
        `Approbation demandee - ${entry.agent}`,
        "",
        entry.title,
        "",
        "Commande :",
        "```",
        String(entry.command ?? "(aucune)").slice(0, 800),
        "```",
        `Risque : ${entry.risk}`,
        `Demande ${shortId}`,
      ].join("\n"),
      components: [
        {
          type: 1, // ACTION_ROW
          components: [
            { type: 2, style: 3, label: "Approuver", custom_id: `ap:${shortId}` },
            { type: 2, style: 4, label: "Refuser", custom_id: `dn:${shortId}` },
            { type: 2, style: 2, label: "Toujours autoriser", custom_id: `al:${shortId}` },
          ],
        },
      ],
    });
    const pushed = this.state.readJson("pushed.json", {});
    pushed[shortId] = {
      approval_id: entry.approval_id,
      channel_id: channelId,
      message_id: sent?.id ?? null,
      title: entry.title,
    };
    this.state.writeJson("pushed.json", pushed);
    return { pushed: true, message_id: sent?.id ?? null };
  }

  stop() {
    this.running = false;
  }
}
