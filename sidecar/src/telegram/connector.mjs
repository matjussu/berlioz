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
import { TelegramApi, extractAttachments, MAX_DOCUMENT_UPLOAD_BYTES } from "./api.mjs";
import { deterministicId, makeEnvelope } from "../bus.mjs";
import { sabotaged } from "../sabotage.mjs";
import { nomCommande, estAutorisee } from "./commandes-allowlist.mjs";
import {
  MAX_VISION_IMAGE_BYTES,
  validerImageVision,
  candidatsPhotoSousPlafond,
} from "../vision.mjs";
import { makeTranscriber } from "./stt.mjs";
import { correct as correctTranscript } from "./stt-corrections.mjs";
import {
  formatRequest,
  formatDecided,
  formatHighRiskConfirm,
  keyboardForRequest,
  keyboardForConfirm,
  parseCallbackData,
  parseKeywordDecision,
  shortId,
} from "./approval-relay.mjs";

/**
 * Refus PERMANENT : porte sur le contenu de l'enveloppe, donc identique au
 * prochain essai. Le superviseur s'en sert pour acker ET tracer plutot que de
 * rejouer sans fin (message poison). Un echec sans ce drapeau vient du reseau :
 * transitoire, non acke, retente.
 */
function refusPermanent(message) {
  const e = new Error(message);
  e.permanent = true;
  return e;
}

/**
 * Type MIME d'apres l'extension. Indicatif : Telegram n'en depend pas pour
 * accepter le fichier, il sert au client pour l'affichage. Un inconnu tombe sur
 * application/octet-stream, qui est le defaut correct et n'empeche RIEN - on
 * n'a donc jamais de refus du a une extension exotique.
 */
const TYPES_MIME = {
  ".pdf": "application/pdf", ".md": "text/markdown", ".txt": "text/plain",
  ".json": "application/json", ".csv": "text/csv", ".html": "text/html",
  ".js": "text/javascript", ".mjs": "text/javascript", ".ts": "text/plain",
  ".py": "text/x-python", ".sh": "text/x-shellscript", ".log": "text/plain",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".zip": "application/zip", ".gz": "application/gzip", ".tar": "application/x-tar",
  ".mp4": "video/mp4", ".mov": "video/quicktime", ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg", ".wav": "audio/wav",
};

function typeMimeDe(chemin) {
  return TYPES_MIME[path.extname(chemin).toLowerCase()] ?? "application/octet-stream";
}

export class TelegramConnector {
  /**
   * @param {object} opts
   * @param {string} opts.dir dossier du connecteur
   * @param {string} opts.slug pseudo-slug bus, ex "tg:jarvis"
   * @param {string} opts.agent slug de l'agent destinataire
   * @param {TelegramApi} opts.api client (mock en test)
   * @param {import('../bus.mjs').Bus} opts.bus
   * @param {(evt: string, params: object) => void} opts.emit
   * @param {import('../image-store.mjs').creerMagasinImages} [opts.imageStore]
   *   magasin d'images ephemere du superviseur (Lot vision). Absent -> le chemin
   *   image agent est inerte (le connecteur garde son affichage inchange).
   */
  constructor({ dir, slug, agent, api, bus, emit, onDecision, stt, imageStore, executerCommande }) {
    this.dir = dir;
    this.slug = slug;
    this.agent = agent;
    this.api = api;
    this.bus = bus;
    this.emit = emit ?? (() => {});
    this.imageStore = imageStore ?? null;
    // callback fourni par le supervisor : relaie la decision au hub.
    this.onDecision = onDecision ?? (() => ({ ok: false, error: "non cable" }));
    // callback fourni par le supervisor (Lot L2) : execute une commande CC native
    // sur l'agent lie et RETOURNE sa sortie (pour livraison au chat d'origine).
    // Absent -> les commandes ne sont pas dispatchees (connecteur inchange).
    this.executerCommande = executerCommande ?? null;
    this.running = false;
    this.consecutiveErrors = 0;
    this.restarts = 0;
    this.lastHeartbeat = null;
    /**
     * CE QUE LE CONNECTEUR EMETTAIT SANS LE RETENIR.
     *
     * Les erreurs et les conflits partaient en evenements (`channel.error`,
     * `channel.conflict`) et personne ne les gardait. Un ecran qui arrive
     * APRES la panne - c'est-a-dire toujours, puisqu'on regarde quand ca ne
     * marche plus - ne pouvait donc pas dire POURQUOI. Retenir la derniere
     * n'ajoute aucun comportement : ca garde ce qui existait deja et qui se
     * perdait.
     */
    this.lastError = null;
    /**
     * Date du dernier MESSAGE recu, distincte du battement. Le battement dit
     * que la boucle tourne ; celle-ci dit que quelqu'un a parle. Une boucle
     * vivante sur un canal silencieux depuis trois jours est un etat
     * parfaitement sain, et un canal qui n'a jamais rien recu est une
     * information utile au moment de l'appairage.
     */
    this.lastMessageAt = null;
    // Cadence plancher de la boucle quand un tour est instantane (voir
    // start). Reglable pour les harnais ; 1 s par defaut.
    this.intervalMs = Number(process.env.ROSTER_POLL_INTERVAL_MS ?? 1000);
    // Coupe-circuit du long-poll en vol, arme par pollOnce, tire par stop().
    this.pollAbort = null;
    // demandes poussees : short_id -> {approval_id, chat_id, message_id, entry}
    this.pushed = new Map();
    // confirmations high risk en cours : short_id -> {action, at}
    this.awaitingConfirm = new Map();

    // STT vocal (optionnel). Si {model, bin} fournis, les vocaux sont
    // transcrits en tache de fond (worker single-flight). Absent -> les vocaux
    // sont publies avec un marqueur "non configure" (pas de crash, setups
    // existants intacts). Le modele n'est PAS fige ici : il vient de la config.
    this.stt = stt ?? null;
    this.transcribe =
      stt?.model && stt?.bin
        ? makeTranscriber({ bin: stt.bin, model: stt.model, spawnFn: stt.spawnFn })
        : null;
    // Worker STT : un seul job a la fois (RAM : un modele charge, jamais 2x).
    this.sttBusy = false;
    // Telechargements photo d'AFFICHAGE en vol (data URI). Fire-and-forget hors
    // de la boucle de poll, mais suivis ici : stop() peut les drainer et les
    // vecteurs peuvent les attendre. Live-only : aucune persistance, une bulle
    // restee "pending" apres un crash disparait au rechargement, comme le reste
    // du fil.
    this.mediaTasks = new Set();
  }

  /** Attend la fin des telechargements photo d'affichage en vol. */
  async settleMedia() {
    await Promise.allSettled([...this.mediaTasks]);
  }

  // Repond DIRECTEMENT dans un chat : sortie d'une commande CC native (Lot L2)
  // ou refus defaut-deny. Une erreur d'envoi est signalee, jamais avalee.
  #repondreChat(chatId, text) {
    return this.api
      .sendMessage({ chatId, text })
      .catch((e) =>
        this.emit("channel.error", {
          connector: this.slug,
          stage: "commande-reply",
          message: String(e?.message || e),
        })
      );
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
    // Levier `canal-sert-inconnu` (lot 2A, regle 9) : le default-deny du pairing
    // tombe, un chat NON appaire est traite comme appaire -> son message est SERVI
    // a l'agent au lieu de partir en pending. Le vecteur qui exige "un inconnu
    // n'est pas servi" ROUGIT. Sans levier, aucun effet (prod).
    if (sabotaged("canal-sert-inconnu")) return true;
    return Boolean(this.allowlist.chats[String(chatId)]);
  }

  approvePairing(chatId, { userId = null } = {}) {
    const list = this.allowlist;
    const key = String(chatId);
    const pending = list.pending[key];
    list.chats[key] = {
      name: pending?.name ?? null,
      paired_at: new Date().toISOString(),
    };
    delete list.pending[key];
    // Le premier utilisateur appaire devient approbateur par defaut (le
    // proprietaire). Les suivants doivent etre ajoutes explicitement.
    list.approvers = list.approvers ?? [];
    const uid = userId ?? pending?.user_id ?? null;
    if (uid !== null && !list.approvers.includes(uid)) {
      list.approvers.push(uid);
    }
    this.#writeJson("allowlist.json", list);
    return list.chats[key];
  }

  /**
   * AUTO-APPROBATION DU PROPRIETAIRE (lot 2A, 22/09, ordre 2026-09-22-0955). Le
   * proprietaire d'un canal cree par tap est le compte humain qui a CONFIRME le
   * deep link sur le bot manager : Telegram le donne AUTHENTIFIE dans l'update
   * `managed_bot.user`. On l'appaire DIRECTEMENT (son chat prive : chat_id ==
   * user_id) et on en fait l'approbateur de ses actions d'agent, sans etape
   * manuelle. Instance-agnostique : c'est le compte qui confirme, jamais un id
   * code en dur. Un chat qui n'est PAS le proprietaire reste soumis au
   * default-deny (isPaired -> pending) - c'est la garantie que le levier
   * `canal-sert-inconnu` falsifie.
   */
  autoApprouverProprietaire(user) {
    if (!user || user.id == null) return null;
    const list = this.allowlist;
    const key = String(user.id);
    const name = [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username || null;
    list.chats[key] = { name, paired_at: new Date().toISOString(), proprietaire: true };
    delete list.pending[key];
    list.approvers = list.approvers ?? [];
    if (!list.approvers.includes(user.id)) list.approvers.push(user.id);
    this.#writeJson("allowlist.json", list);
    return list.chats[key];
  }

  /**
   * LIRE n'est pas DECIDER. Un chat apparie peut etre un GROUPE : sans
   * cette distinction, n'importe quel membre pourrait approuver une action
   * sensible a la place du proprietaire. Une decision exige donc que le
   * CHAT soit apparie ET que l'UTILISATEUR soit approbateur declare.
   */
  isApprover(userId) {
    // sabotage p7-no-approver-check : tout le monde peut decider
    if (sabotaged("p7-no-approver-check")) return true;
    const list = this.allowlist;
    const approvers = list.approvers ?? [];
    // Aucun approbateur declare (workspace ancien) : personne ne decide a
    // distance. On refuse plutot que d'ouvrir par defaut.
    if (approvers.length === 0) return false;
    return approvers.includes(userId);
  }

  #addPending(chatId, name, userId = null) {
    const list = this.allowlist;
    const key = String(chatId);
    if (list.chats[key] || list.pending[key]) return false;
    list.pending[key] = {
      name,
      user_id: userId,
      first_seen: new Date().toISOString(),
    };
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
      // Taps sur les boutons inline : traites hors du chemin channel-in
      // (une decision n'est pas un message a livrer a l'agent).
      if (update.callback_query) {
        const cq = update.callback_query;
        this.pendingCallbacks = this.pendingCallbacks ?? [];
        this.pendingCallbacks.push(cq);
        this.setOffset(update.update_id + 1);
        continue;
      }
      const message = update.message;
      if (!message) {
        this.setOffset(update.update_id + 1);
        continue;
      }
      const chatId = message.chat?.id;

      // Fallback mot-cle ("oui <id>" / "non <id>") : l'id est obligatoire,
      // un simple "ok" ne vaut jamais approbation.
      const kw = parseKeywordDecision(message.text);
      if (kw && this.isPaired(chatId)) {
        this.pendingKeywords = this.pendingKeywords ?? [];
        this.pendingKeywords.push({ kw, message });
        this.setOffset(update.update_id + 1);
        continue;
      }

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
        if (this.#addPending(chatId, name, message.from?.id ?? null)) {
          this.emit("channel.pairing-request", {
            connector: this.slug,
            chat_id: chatId,
            name,
          });
        }
        this.setOffset(update.update_id + 1);
        continue;
      }

      // COMMANDES CC NATIVES depuis Telegram (Lot L2). Un message qui est une
      // commande "/nom" de l'ALLOWLIST est dispatche NATIVEMENT a l'agent lie
      // (chemin BRUT, PAS le bus qui enrobe [BUS]) et sa sortie revient dans CE
      // chat (flag D : sans channel-in, rien ne la ramenerait). Hors allowlist ->
      // refus court (DEFAUT-DENY). UNIVERSEL : ce code vit dans la BASE, tout bot
      // en herite et dispatche a SON `this.agent`. "/clear" est route cote
      // supervisor vers agent.clear-reboot (comme l'UI), pas un /clear nu.
      const nomCmd = nomCommande(message.text);
      if (nomCmd !== null) {
        const autorisee = estAutorisee(nomCmd) || sabotaged("allowlist-telegram-ouverte");
        if (!autorisee) {
          // DEFAUT-DENY : jamais dispatchee.
          this.#repondreChat(chatId, "Commande non autorisee depuis Telegram.");
          this.emit("security.commande-refusee", {
            connector: this.slug,
            agent: this.agent,
            commande: nomCmd,
            chat_id: chatId,
          });
          this.setOffset(update.update_id + 1);
          delivered++;
          continue;
        }
        // Dispatch NATIF + capture-et-livraison, HORS de la boucle de poll (async,
        // suivi dans mediaTasks pour que stop()/settleMedia le drainent).
        this.emit("channel.commande", {
          connector: this.slug,
          agent: this.agent,
          commande: nomCmd,
          chat_id: chatId,
        });
        const tache = Promise.resolve()
          .then(() =>
            this.executerCommande
              ? this.executerCommande(this.agent, message.text)
              : "(commande non cablee)"
          )
          .then((reply) => this.#repondreChat(chatId, String(reply || "(aucune sortie)")))
          .catch((e) => this.#repondreChat(chatId, `Erreur commande : ${String(e?.message || e)}`))
          .finally(() => this.mediaTasks.delete(tache));
        this.mediaTasks.add(tache);
        this.setOffset(update.update_id + 1);
        delivered++;
        continue;
      }

      // VOCAL : on ne le publie PAS ici. La transcription (distil ~2,5 min)
      // ne doit jamais bloquer la boucle de poll (seuil sante 78 s). On accuse
      // reception (reaction 👀), on met le job en file DURABLEMENT, PUIS on
      // avance l'offset : l'ancre de durabilite du vocal est la file, pas le
      // bus. Le worker garantit la publication (dedup id deterministe -> rejeu
      // au restart sans double livraison).
      const voice = extractAttachments(message).find((a) => a.kind === "voice");
      if (voice) {
        // AFFICHAGE : bulle vocale posee TOUT DE SUITE (icone + "transcription
        // en cours"). La transcription (~2,5 min) arrivera EN BLOC par un
        // chat.inbound.update depuis le worker STT. Chemin d'entree agent
        // inchange : le vocal n'est publie au bus qu'apres transcription.
        this.emit("chat.inbound", {
          agent: this.agent,
          key: `${this.slug}:${message.message_id}`,
          kind: "voice",
          text: "",
          at: message.date
            ? new Date(message.date * 1000).toISOString()
            : new Date().toISOString(),
          via: this.slug,
        });
        this.#ackVoiceReceived(chatId, message.message_id);
        this.#enqueueSttJob({
          update_id: update.update_id,
          chat_id: chatId,
          message_id: message.message_id,
          file_id: voice.file_id,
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
          reply_to_message_id: message.reply_to_message?.message_id ?? null,
        });
        this.setOffset(update.update_id + 1);
        delivered++;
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

      // AFFICHAGE : bulle entrante posee AVANT le publish (ordre entrant-avant-
      // reponse). Une photo affiche sa legende et un cadre en attente ; son
      // image est telechargee hors boucle et arrive par chat.inbound.update.
      //
      // Le channel-in #1 ci-dessus (caption + attachments-metadata) reste
      // INCHANGE et publie de facon SYNCHRONE : la legende de la photo survit
      // meme si le download echoue ou si le process meurt (D1, decision Matteo
      // 21/08). Le download async publie EN PLUS un channel-in #2 porteur de
      // l'image (ref magasin), en miroir du chemin vocal STT. Une photo produit
      // donc DEUX enveloppes agent : la legende (durable) et l'image (live-only,
      // perdue si crash pendant download - cout assume D1).
      const photo = extractAttachments(message).find((a) => a.kind === "photo");
      const key = `${this.slug}:${message.message_id}`;
      this.emit("chat.inbound", {
        agent: this.agent,
        key,
        kind: photo ? "photo" : "text",
        text: message.text ?? message.caption ?? "",
        at: message.date
          ? new Date(message.date * 1000).toISOString()
          : new Date().toISOString(),
        via: this.slug,
      });
      if (photo) {
        const ctx = {
          update_id: update.update_id,
          message_id: message.message_id,
          chat_id: chatId,
          user: {
            id: message.from?.id ?? null,
            username: message.from?.username ?? null,
            name:
              [message.from?.first_name, message.from?.last_name].filter(Boolean).join(" ") || null,
          },
          ts_channel: message.date ? new Date(message.date * 1000).toISOString() : null,
          caption: message.caption ?? message.text ?? "",
          attachments: extractAttachments(message),
          reply_to_message_id: message.reply_to_message?.message_id ?? null,
        };
        const task = this.#downloadPhotoAndEmit({
          key,
          part: photo,
          sizes: Array.isArray(message.photo) ? message.photo : [],
          ctx,
        }).finally(() => this.mediaTasks.delete(task));
        this.mediaTasks.add(task);
      }

      // 1. PUBLISH (persistance inbox agent) ... 2. ... PUIS offset.
      // sabotage t1-offset-first : ordre inverse = at-most-once, un crash
      // entre les deux perd le message.
      //
      // ROSTER_CRASH_AFTER=between : levier de TEST (pas un sabotage) qui
      // tue le process ENTRE les deux ecritures. C'est la seule fenetre ou
      // leur ordre a une consequence observable :
      //   ordre correct  -> publie mais offset non avance : au restart
      //                     l'update est reservi, le message survit ;
      //   ordre inverse  -> offset avance mais rien publie : le message est
      //                     PERDU, definitivement.
      // Sans ce point d'arret, aucun test ne traverse cette fenetre et la
      // regle publish-avant-offset n'est verifiee par rien.
      //
      // PHOTO : LIVRAISON UNIQUE (revision D1, 22/08). On NE publie PAS le
      // channel-in generique #1 (file_id-seul) : il declenchait un tour "je ne
      // peux pas lire l'image" AVANT que l'image arrive (channel-in #2). Le
      // chemin async (#downloadPhotoAndEmit -> #emitAgentImage) publie l'UNIQUE
      // channel-in agent quand l'image est prete (caption + image, ou +error, ou
      // +attachments sans magasin). L'offset avance quand meme ; contrepartie
      // ASSUMEE (option A, Matteo 22/08) : un crash pendant le download perd la
      // photo pour l'agent (fenetre sub-seconde, rare). L'AFFICHAGE (bulle) reste
      // inchange : chat.inbound sync + chat.inbound.update async.
      const crashBetween = process.env.ROSTER_CRASH_AFTER === "between";
      if (sabotaged("t1-offset-first")) {
        this.setOffset(update.update_id + 1);
        if (crashBetween) process.exit(99);
        if (!photo) this.bus.publish(envelope);
      } else {
        if (!photo) this.bus.publish(envelope);
        if (crashBetween) process.exit(99);
        this.setOffset(update.update_id + 1);
      }
      delivered++;
    }
    return delivered;
  }

  // ---------- STT vocal (file persistee + worker single-flight) ----------

  #sttDir() {
    const d = path.join(this.dir, "stt");
    fs.mkdirSync(path.join(d, "tmp"), { recursive: true });
    return d;
  }

  #queueFile() {
    return path.join(this.#sttDir(), "queue.jsonl");
  }

  /** Accuse reception d'un vocal (reaction 👀). Best-effort, non bloquant :
   *  l'ack ne doit jamais retarder la boucle de poll ni faire echouer l'enqueue. */
  #ackVoiceReceived(chatId, messageId) {
    const emoji = this.#readJson("connector.json", {}).emoji_vu ?? "\u{1F440}";
    Promise.resolve()
      .then(() => this.api.setMessageReaction({ chatId, messageId, emoji }))
      .catch(() => {});
  }

  /** Ajoute un job a la file DURABLEMENT (flush) : c'est l'ancre de durabilite
   *  du vocal, posee AVANT l'avance de l'offset. */
  #enqueueSttJob(job) {
    fs.appendFileSync(this.#queueFile(), JSON.stringify(job) + "\n");
  }

  #readSttQueue() {
    const p = this.#queueFile();
    if (!fs.existsSync(p)) return [];
    return fs
      .readFileSync(p, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  }

  /** Retire un job (par update_id) APRES publication reussie. */
  #removeSttJob(updateId) {
    const rest = this.#readSttQueue().filter((j) => j.update_id !== updateId);
    fs.writeFileSync(
      this.#queueFile(),
      rest.map((j) => JSON.stringify(j)).join("\n") + (rest.length ? "\n" : "")
    );
  }

  /**
   * AFFICHAGE photo : telecharge l'image EN MEMOIRE et l'emet en data URI. Pas
   * d'ecriture disque (decision Matteo 20/08, live-only, pas de fichiers
   * orphelins). Le data URI est le seul vehicule qui rend a l'identique en
   * Tauri ET en mode navigateur (le harnais de verif), ou convertFileSrc/asset
   * protocol n'existe pas. Echec jamais tu (regle 9) : la bulle reste, media
   * passe en "error".
   *
   * LIVRAISON AGENT (revision D1, 22/08) : ce chemin publie l'UNIQUE channel-in
   * agent d'une photo, quand l'image est prete (le channel-in #1 file_id-seul a
   * ete supprime cote boucle). Une seule livraison, jamais de tour "je ne peux
   * pas lire l'image" avant l'image. Succes -> image{ref} ; echec download ici ->
   * image{error} ; sans magasin / rejet garde -> voir #emitAgentImage.
   */
  async #downloadPhotoAndEmit({ key, part, sizes = [], ctx = null }) {
    let bytes;
    const mime = part.mime || "image/jpeg";
    try {
      const meta = await this.api.getFile(part.file_id);
      bytes = await this.api.downloadFile(meta.file_path);
      const b64 = Buffer.from(bytes).toString("base64");
      this.emit("chat.inbound.update", {
        agent: this.agent,
        key,
        media: { state: "ready", dataUri: `data:${mime};base64,${b64}` },
      });
    } catch (e) {
      this.lastError = {
        at: new Date().toISOString(),
        stage: "photo",
        message: String(e?.message || e),
      };
      this.emit("chat.inbound.update", {
        agent: this.agent,
        key,
        media: { state: "error" },
      });
      // Chemin agent : le download a echoue -> UNE livraison caption+attachments
      // + image{error} (jamais muet, regle 9). Plus de #1 sync : c'est la seule
      // enveloppe agent, publiee meme sans magasin (l'agent sait qu'une photo est
      // arrivee et n'a pas pu etre lue).
      if (ctx) {
        this.#publishImageEnvelope(ctx, { error: "download", detail: String(e?.message || e) });
      }
      return;
    }
    await this.#emitAgentImage({ part, sizes, ctx, biggestBytes: bytes, mime });
  }

  /**
   * Chemin VISION vers l'agent : garde taille/MIME, choix de la plus grande
   * taille Telegram sous plafond (pas de lib de downscale), depot au magasin,
   * puis l'UNIQUE channel-in porteur de la REF. Toute issue (succes OU rejet) est
   * visible cote agent (regle 9), en UNE livraison.
   *
   * SANS MAGASIN (test / non branche) : on publie quand meme UNE livraison
   * caption + attachments (l'agent n'est pas aveugle a la photo), sans bloc image
   * - il n'y a nulle part ou stocker la ref. Ce n'est plus "inerte" comme avant
   * la revision D1, sinon supprimer le #1 rendrait l'agent muet sur les photos.
   */
  async #emitAgentImage({ part, sizes, ctx, biggestBytes, mime }) {
    if (!ctx) return;
    if (!this.imageStore) {
      this.#publishImageEnvelope(ctx, null); // caption + attachments, pas d'image
      return;
    }
    try {
      let bytes = biggestBytes;
      // Le plus gros (deja telecharge pour l'affichage) depasse le plafond :
      // on descend les tailles Telegram, de la plus grande utilisable a la plus
      // petite, jusqu'a des octets reels sous plafond.
      if (bytes.length > MAX_VISION_IMAGE_BYTES) {
        const candidats = candidatsPhotoSousPlafond(sizes, MAX_VISION_IMAGE_BYTES).filter(
          (c) => c.file_id !== part.file_id
        );
        bytes = null;
        for (const c of candidats) {
          try {
            const meta = await this.api.getFile(c.file_id);
            const b = await this.api.downloadFile(meta.file_path);
            if (b.length <= MAX_VISION_IMAGE_BYTES) {
              bytes = b;
              break;
            }
          } catch {
            // taille suivante
          }
        }
        if (!bytes) {
          this.#publishImageEnvelope(ctx, {
            error: "trop_lourde",
            detail: `aucune taille sous ${MAX_VISION_IMAGE_BYTES} octets`,
          });
          return;
        }
      }
      const verdict = validerImageVision({ mime, size: bytes.length });
      if (!verdict.ok) {
        this.#publishImageEnvelope(ctx, { error: verdict.reason, detail: verdict.detail });
        return;
      }
      const data = Buffer.from(bytes).toString("base64");
      const ref = this.imageStore.poser({ data, media_type: verdict.media_type, size: bytes.length });
      this.#publishImageEnvelope(ctx, { ref, media_type: verdict.media_type, size: bytes.length });
    } catch (e) {
      this.#publishImageEnvelope(ctx, { error: "vision", detail: String(e?.message || e) });
    }
  }

  /**
   * Publie l'UNIQUE channel-in agent d'une photo (revision D1, 22/08). Id
   * DETERMINISTE de BASE (plus de suffixe "photo") : c'est desormais la SEULE
   * enveloppe agent pour ce message, et le meme id qu'un rejeu produit -> dedup.
   * Le payload porte TOUJOURS text(caption) + attachments (metadata file_id) ;
   * `image` est optionnel : { ref, media_type, size } (succes) OU { error, detail }
   * (echec/rejet visible, regle 9) OU null (sans magasin -> agent pas aveugle,
   * mais pas de bloc image). Le payload ne porte JAMAIS de base64 (D2 : ref seule).
   */
  #publishImageEnvelope(ctx, image) {
    const payload = {
      channel: "telegram",
      channel_id: this.api.hash,
      chat_id: ctx.chat_id,
      message_id: ctx.message_id,
      user: ctx.user,
      ts_channel: ctx.ts_channel,
      text: ctx.caption ?? "",
      attachments: ctx.attachments ?? [],
      reply_to_message_id: ctx.reply_to_message_id ?? null,
    };
    if (image) payload.image = image;
    const envelope = makeEnvelope({
      id: deterministicId("telegram", this.api.hash, String(ctx.update_id)),
      from: this.slug,
      to: this.agent,
      type: "channel-in",
      payload,
    });
    this.bus.publish(envelope);
  }

  /** Un tour du worker : traite AU PLUS un job (single-flight -> un seul modele
   *  charge a la fois, RAM plafonnee). Rejoue-safe : le job n'est retire
   *  qu'apres publish, et l'id d'enveloppe est deterministe (dedup). */
  async processSttOnce() {
    if (this.sttBusy) return false;
    const queue = this.#readSttQueue();
    if (!queue.length) return false;
    this.sttBusy = true;
    const job = queue[0];
    const tmp = path.join(this.#sttDir(), "tmp", `${job.update_id}.oga`);
    try {
      let result;
      if (!this.transcribe) {
        // STT non configure : on ne perd pas le vocal, on le signale a l'agent.
        result = { ok: false, error: "STT non configure (modele/binaire absents)" };
      } else {
        // Telechargement du vocal (seule etape reseau ; la transcription, elle,
        // est 100% locale -> falsif offline).
        const meta = await this.api.getFile(job.file_id);
        const bytes = await this.api.downloadFile(meta.file_path);
        fs.writeFileSync(tmp, Buffer.from(bytes));
        result = await this.transcribe(tmp, { language: "fr" });
      }

      // Correction POST-transcription deterministe : remplace des mishearings
      // de noms propres CIBLES (Jarvis, Claudette, Roster...) par le bon terme.
      // Le dico est re-lu ici -> editer le fichier prend effet au vocal suivant,
      // sans redemarrage. On trace ce qui a ete corrige.
      let corrections = [];
      if (result.ok && result.text) {
        const c = correctTranscript(result.text, this.stt?.correctionsFile);
        result.text = c.text;
        corrections = c.applied;
      }

      const envelope = makeEnvelope({
        id: deterministicId("telegram", this.api.hash, String(job.update_id)),
        from: this.slug,
        to: this.agent,
        type: "channel-in",
        payload: {
          channel: "telegram",
          channel_id: this.api.hash,
          chat_id: job.chat_id,
          message_id: job.message_id,
          user: job.user,
          ts_channel: job.ts_channel,
          // payload.text porte la transcription : l'agent lit un vocal comme
          // un texte, zero changement cote agent-child. En cas d'echec, texte
          // vide MAIS transcription.error present -> jamais un vide silencieux
          // (regle 9), l'agent SAIT qu'un vocal est arrive.
          text: result.ok ? result.text : "",
          transcription: result.ok
            ? {
                engine: "berlioz-stt",
                model: result.model ?? this.stt?.model ?? null,
                source: "voice",
                duration_s: result.duration_s ?? null,
                corrections,
              }
            : { source: "voice", error: result.error ?? "echec transcription" },
          attachments: [{ kind: "voice", file_id: job.file_id }],
          reply_to_message_id: job.reply_to_message_id ?? null,
        },
      });
      this.bus.publish(envelope);
      // AFFICHAGE : la transcription (ou son echec) rejoint la bulle vocale par
      // cle, EN BLOC. Echec jamais tu (regle 9) : state "error" affiche
      // "transcription impossible", jamais un vide muet.
      this.emit("chat.inbound.update", {
        agent: this.agent,
        key: `${this.slug}:${job.message_id}`,
        transcription: result.ok
          ? {
              state: "done",
              text: result.text,
              model: result.model ?? this.stt?.model ?? null,
              corrections,
            }
          : { state: "error", error: result.error ?? "echec transcription" },
      });
      // Publie -> on peut retirer le job et nettoyer le temporaire.
      this.#removeSttJob(job.update_id);
      try {
        fs.rmSync(tmp, { force: true });
      } catch {}
      this.emit("channel.transcribed", {
        connector: this.slug,
        chat_id: job.chat_id,
        ok: result.ok,
      });
      return true;
    } catch (e) {
      // Erreur INATTENDUE (reseau download, IO) : on NE retire PAS le job, il
      // sera rejoue au tour suivant / au restart. On journalise et on rend la
      // main pour ne pas boucler a chaud.
      this.lastError = {
        at: new Date().toISOString(),
        stage: "stt",
        message: String(e?.message || e),
      };
      this.emit("channel.error", {
        connector: this.slug,
        stage: "stt",
        message: String(e?.message || e),
      });
      return false;
    } finally {
      this.sttBusy = false;
    }
  }

  // ---------- relais d'approbation ----------

  /** Chat du proprietaire = premier chat apparie (V1 : un seul par connecteur). */
  ownerChatId() {
    const chats = Object.keys(this.allowlist.chats ?? {});
    return chats.length ? Number(chats[0]) : null;
  }

  /** Pousse une demande d'approbation sur le canal, avec clavier inline. */
  async pushApproval(entry) {
    const chatId = this.ownerChatId();
    if (chatId === null) {
      this.emit("channel.error", {
        connector: this.slug,
        stage: "push-approval",
        message: "aucun chat apparie : impossible de pousser la demande",
      });
      return { pushed: false };
    }
    const sent = await this.api.sendMessage({
      chatId,
      text: formatRequest(entry),
      inlineKeyboard: keyboardForRequest(entry),
    });
    const sid = shortId(entry.approval_id);
    this.pushed.set(sid, {
      approval_id: entry.approval_id,
      chat_id: chatId,
      message_id: sent?.message_id ?? null,
      entry,
    });
    this.#writeJson("pushed.json", Object.fromEntries(this.pushed));
    this.emit("channel.approval-pushed", {
      connector: this.slug,
      approval_id: entry.approval_id,
      chat_id: chatId,
      message_id: sent?.message_id ?? null,
    });
    return { pushed: true, message_id: sent?.message_id ?? null };
  }

  #restorePushed() {
    if (this.pushed.size) return;
    const saved = this.#readJson("pushed.json", {});
    for (const [k, v] of Object.entries(saved)) this.pushed.set(k, v);
  }

  /** Edite le message d'origine et RETIRE les boutons (anti double tap). */
  #rememberDecided(rec, decision) {
    const done = this.#readJson("decided.json", {});
    done[shortId(rec.approval_id)] = {
      decision,
      at: new Date().toISOString(),
    };
    this.#writeJson("decided.json", done);
  }

  async #finalizeMessage(rec, decision, by) {
    this.#rememberDecided(rec, decision);
    try {
      await this.api.editMessageText({
        chatId: rec.chat_id,
        messageId: rec.message_id,
        text: formatDecided(rec.entry, { decision, by, at: Date.now() }),
        inlineKeyboard: null,
      });
    } catch (e) {
      this.emit("channel.error", {
        connector: this.slug,
        stage: "edit-decision",
        message: String(e?.message || e),
      });
    }
  }

  /**
   * Traite un tap. Verifie DEUX choses distinctes : le chat est apparie
   * (droit de lire) ET l'utilisateur est approbateur (droit de decider).
   */
  async handleCallbackQuery(cq) {
    this.#restorePushed();
    const chatId = cq.message?.chat?.id;
    const userId = cq.from?.id;
    const parsed = parseCallbackData(cq.data);

    const reject = async (reason, incident) => {
      await this.api.answerCallbackQuery({
        callbackQueryId: cq.id,
        text: reason,
        showAlert: true,
      });
      if (incident) {
        this.emit("security.unauthorized-decision", {
          connector: this.slug,
          chat_id: chatId,
          user_id: userId,
          username: cq.from?.username ?? null,
          reason: incident,
        });
      }
      return { rejected: true, reason: incident ?? reason };
    };

    if (!parsed) return reject("Action inconnue.", null);
    if (!this.isPaired(chatId))
      return reject(
        "Ce chat n'est pas appaire a Roster.",
        "callback depuis un chat non appaire"
      );
    // LIRE != DECIDER : un chat apparie peut etre un groupe.
    if (!this.isApprover(userId))
      return reject(
        "Tu n'es pas autorise a approuver les actions de cet agent.",
        "utilisateur non approbateur (chat appaire)"
      );

    const rec = this.pushed.get(parsed.short_id);
    if (!rec) {
      // Demande deja traitee (typiquement un double tap) : on dit ce qui
      // s'est reellement passe plutot qu'un "introuvable" trompeur.
      const done = (this.#readJson("decided.json", {}) ?? {})[parsed.short_id];
      const label =
        done?.decision === "approved"
          ? "Deja approuvee."
          : done?.decision === "denied"
            ? "Deja refusee."
            : done?.decision === "expired"
              ? "Demande expiree."
              : "Demande introuvable ou deja archivee.";
      await this.api.answerCallbackQuery({
        callbackQueryId: cq.id,
        text: done ? `${label} Aucune action supplementaire.` : label,
      });
      return { already_decided: Boolean(done) };
    }

    if (parsed.action === "cancel") {
      this.awaitingConfirm.delete(parsed.short_id);
      await this.api.editMessageText({
        chatId: rec.chat_id,
        messageId: rec.message_id,
        text: formatRequest(rec.entry),
        inlineKeyboard: keyboardForRequest(rec.entry),
      });
      await this.api.answerCallbackQuery({
        callbackQueryId: cq.id,
        text: "Annule.",
      });
      return { cancelled: true };
    }

    // Risque eleve : confirmation en 2 temps. L'etat vit ICI, cote
    // connecteur, et non dans le callback_data (fabricable par le client) :
    // un tap "confirmer" forge sans 1re etape ne passe pas.
    const isHigh = rec.entry.risk === "high";
    const pendingConfirm = this.awaitingConfirm.get(parsed.short_id);
    if (isHigh && !parsed.confirm) {
      this.awaitingConfirm.set(parsed.short_id, {
        action: parsed.action,
        scope: parsed.scope,
        at: Date.now(),
      });
      await this.api.editMessageText({
        chatId: rec.chat_id,
        messageId: rec.message_id,
        text: formatHighRiskConfirm(rec.entry, parsed.action),
        inlineKeyboard: keyboardForConfirm(rec.entry, parsed.action),
      });
      await this.api.answerCallbackQuery({
        callbackQueryId: cq.id,
        text: "Risque eleve : confirme une seconde fois.",
      });
      return { awaiting_confirm: true };
    }
    if (parsed.confirm && !pendingConfirm) {
      return reject(
        "Confirmation invalide : recommence depuis la demande.",
        "tap de confirmation sans premiere etape"
      );
    }

    const action = pendingConfirm?.action ?? parsed.action;
    const scope = pendingConfirm?.scope ?? parsed.scope;
    this.awaitingConfirm.delete(parsed.short_id);

    // Decision relayee au hub (par le supervisor).
    const res = await this.onDecision({
      approval_id: rec.approval_id,
      decision: action === "approve" ? "approved" : "denied",
      by: "telegram",
      scope,
      note: `tap de ${cq.from?.username ?? userId}`,
    });

    if (!res.ok) {
      // deja traitee (double tap) : retour utilisateur propre, pas d'erreur
      // silencieuse, et on nettoie le message pour retirer les boutons.
      await this.api.answerCallbackQuery({
        callbackQueryId: cq.id,
        text: `Deja traitee (${res.error}).`,
      });
      await this.#finalizeMessage(rec, res.current_status ?? "denied", "telegram");
      this.pushed.delete(parsed.short_id);
      this.#writeJson("pushed.json", Object.fromEntries(this.pushed));
      return { already_decided: true };
    }

    await this.api.answerCallbackQuery({
      callbackQueryId: cq.id,
      text: action === "approve" ? "Approuve." : "Refuse.",
    });
    await this.#finalizeMessage(
      rec,
      action === "approve" ? "approved" : "denied",
      "telegram"
    );
    this.pushed.delete(parsed.short_id);
    this.#writeJson("pushed.json", Object.fromEntries(this.pushed));
    this.emit("channel.approval-decided", {
      connector: this.slug,
      approval_id: rec.approval_id,
      decision: action,
      scope,
      user_id: userId,
    });
    return { decided: true, decision: action, scope };
  }

  /** Marque une demande expiree/traitee ailleurs (UI) sur le canal. */
  async finalizeExternal(approvalId, decision, by) {
    this.#restorePushed();
    const sid = shortId(approvalId);
    const rec = this.pushed.get(sid);
    if (!rec) return { updated: false };
    await this.#finalizeMessage(rec, decision, by);
    this.pushed.delete(sid);
    this.#writeJson("pushed.json", Object.fromEntries(this.pushed));
    return { updated: true };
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
    // sabotage t3bis-no-trace : aucune trace d'envoi persistee
    if (sabotaged("t3bis-no-trace")) return;
    fs.appendFileSync(this.#file("sent.jsonl"), JSON.stringify(rec) + "\n");
  }

  /**
   * Consigne un refus DEFINITIF dans le meme journal que les envois. Volontaire :
   * l'histoire d'une enveloppe se lit d'un seul fichier, et un refus est une
   * issue de livraison au meme titre qu'un envoi. Le statut est distinct de
   * "sent" - on ne reproduit pas le mensonge que D2 a ferme, on nomme un refus
   * comme un refus.
   *
   * Appele juste AVANT l'ack du superviseur : sans cette ligne ecrite, la raison
   * du refus disparaitrait au moment meme ou l'on cesse de retenter.
   */
  tracerRefusDefinitif(envelope, raison) {
    this.#trace({
      envelope_id: envelope.id,
      status: "refuse-definitivement",
      from: envelope.from,
      raison,
      ts: new Date().toISOString(),
    });
  }

  /**
   * Resout l'image d'un payload SORTANT. Rend `null` si le payload n'en demande
   * aucune (chemin texte normal), `{ok:true, bytes, mimeType, filename}` si elle
   * est livrable, `{ok:false, raison}` sinon - et un `ok:false` FAIT ECHOUER
   * l'envoi, il ne degrade pas vers un texte seul.
   *
   * DEUX FORMES, UNE SEULE SUPPORTEE, ET C'EST DELIBERE (decision Jarvis 09/09).
   *
   * `image.ref` (magasin) est la forme retenue. Elle ne transporte pas d'octets
   * dans l'enveloppe, elle reutilise la garde qui existe deja cote superviseur
   * (une ref morte est refusee avant publication) et elle n'ouvre AUCUNE surface
   * de lecture nouvelle.
   *
   * `attachments[{path}]` est REFUSEE, et pas par paresse : accepter un chemin de
   * systeme de fichiers fourni par un agent, c'est lui donner une primitive de
   * lecture de fichier arbitraire vers un chat Telegram - donc d'exfiltration
   * (~/.ssh/id_rsa, le token du bot). Le refus est EXPLICITE et nomme la forme
   * a utiliser : c'est cette forme que Jarvis avait employee le 09/09, et le
   * silence d'alors est precisement ce qu'on corrige.
   */
  #resoudreImageSortante(p) {
    const ref = p?.image?.ref;
    if (ref) {
      if (!this.imageStore) {
        return { ok: false, raison: `image ${ref} demandee mais ce connecteur n'a pas de magasin d'images` };
      }
      const img = this.imageStore.resoudre(ref);
      if (!img) {
        return { ok: false, raison: `image ${ref} inconnue ou expiree du magasin : rien n'a ete envoye` };
      }
      return {
        ok: true,
        bytes: Buffer.from(img.data, "base64"),
        mimeType: img.media_type ?? "image/png",
        filename: `image.${(img.media_type ?? "image/png").split("/")[1] ?? "png"}`,
      };
    }
    if (Array.isArray(p?.attachments) && p.attachments.length > 0) {
      return {
        ok: false,
        raison:
          "envoi de piece jointe par `attachments` non supporte en sortie " +
          "(un chemin de fichier fourni par un agent serait une primitive " +
          "d'exfiltration). Passe l'image par le magasin : payload { image: { ref: \"img:...\" } }.",
      };
    }
    return null;
  }

  /**
   * Resout le FICHIER d'un payload sortant : `document: { path, nom? }`.
   *
   * POURQUOI UN CHEMIN, ET PAS UNE REF DE MAGASIN. Mesure du 09/09 : le magasin
   * d'images garde le base64 EN MEMOIRE, plafonne a 64 Mo au total. Un fichier de
   * 50 Mo - le maximum que Telegram accepte - fait 66,7 Mo une fois encode : il
   * ne rentre pas, et en tentant il evincerait toutes les images en attente. Le
   * magasin est le bon vehicule pour une capture, pas pour un fichier.
   *
   * >>> CE CHEMIN N'EST SUR QUE PARCE QUE LA DESTINATION EST VERROUILLEE. <<<
   * Lire un chemin arbitraire n'est pas une exfiltration TANT QUE le fichier ne
   * peut aller qu'au chat appaire de Matteo, sur le connecteur de l'agent. Ce
   * sont les trois verrous de `verrou-destination.mjs` + le controle de pairage
   * de deliverOut qui portent cette propriete. Si l'un d'eux est desserre un
   * jour, "tous chemins" redevient une primitive d'exfiltration complete : un
   * agent lirait ~/.ssh/id_rsa et l'enverrait ou il veut. Ne pas toucher a l'un
   * sans relire l'autre - c'est le sens de l'ordre impose par Matteo le 09/09
   * (verrou AVANT l'ouverture du contenu, jamais l'inverse).
   *
   * Le fichier est lu ICI, cote superviseur, jamais par l'agent : l'agent nomme
   * un chemin, il ne manipule pas d'octets.
   */
  #resoudreDocumentSortant(p) {
    const doc = p?.document;
    if (!doc) return null;
    const chemin = typeof doc === "string" ? doc : doc.path;
    if (!chemin || typeof chemin !== "string") {
      return { ok: false, raison: 'document sans `path` : attendu { document: { path: "/chemin/vers/fichier" } }' };
    }
    let st;
    try {
      st = fs.statSync(chemin);
    } catch {
      return { ok: false, raison: `fichier introuvable ou illisible : ${chemin}` };
    }
    if (!st.isFile()) {
      return { ok: false, raison: `${chemin} n'est pas un fichier ordinaire (dossier, lien casse ou peripherique)` };
    }
    if (st.size === 0) {
      // Telegram refuse un fichier vide, et le refus distant serait opaque.
      return { ok: false, raison: `fichier vide : ${chemin} (0 octet, Telegram le refuserait)` };
    }
    if (st.size > MAX_DOCUMENT_UPLOAD_BYTES) {
      return {
        ok: false,
        raison: `fichier trop lourd : ${st.size} octets > ${MAX_DOCUMENT_UPLOAD_BYTES} (plafond Telegram). Rien n'a ete envoye.`,
      };
    }
    let bytes;
    try {
      bytes = fs.readFileSync(chemin);
    } catch (e) {
      return { ok: false, raison: `lecture impossible de ${chemin} : ${String(e?.message || e)}` };
    }
    return {
      ok: true,
      bytes,
      filename: (doc.nom && String(doc.nom)) || path.basename(chemin),
      mimeType: typeMimeDe(chemin),
    };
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

    // MEDIA SORTANT A L'ECRAN (09/09). Le fil de Berlioz ne montrait qu'une
    // moitie de conversation : une photo que Matteo ENVOIE s'y affichait, une
    // photo que l'agent envoie non. On pose ici la bulle EN ATTENTE, avant tout
    // controle, pour que son issue - envoye OU REFUSE - soit visible.
    //
    // POSEE AVANT LES VERROUS, ET C'EST LE POINT. Si on ne la posait qu'apres
    // resolution, un envoi refuse n'apparaitrait nulle part : c'est l'angle mort
    // actuel, ou un refus ne vit que dans sent.jsonl et que personne ne voit. La
    // bulle n'AFFIRME rien tant qu'elle est en attente - elle dit "un envoi est
    // en cours", pas "c'est parti".
    //
    // Seuls les MEDIAS en posent une : le texte d'un agent est deja dans le fil
    // par son tour (chat.stream), lui en poser une le ferait apparaitre deux
    // fois. Levier : media-sortant-invisible.
    const kindSortant = p?.document ? "document" : p?.image ? "photo" : null;
    const suitLeMedia = !!kindSortant && !sabotaged("media-sortant-invisible");
    if (suitLeMedia) {
      this.emit("chat.outbound", {
        agent: this.agent,
        key: envelope.id,
        kind: kindSortant,
        at: new Date().toISOString(),
        via: this.slug,
        text: p.text ?? "",
        ...(kindSortant === "document"
          ? {
              // Nom annonce des l'intention : le chip doit dire QUOI meme si
              // l'envoi echoue ensuite. "rapport.pdf refuse" est actionnable,
              // "un fichier refuse" ne l'est pas.
              nom:
                (p.document?.nom && String(p.document.nom)) ||
                path.basename(String(p.document?.path ?? "")) ||
                "fichier",
            }
          : {}),
      });
    }
    // Toute sortie de deliverOut qui n'est PAS un envoi confirme doit clore
    // cette bulle sur un echec NOMME : une bulle laissee en attente pour
    // toujours serait un troisieme mensonge - ni succes, ni echec, juste un
    // ecran qui ne finit jamais de dire ce qu'il a fait.
    const echecMedia = (raison) => {
      if (suitLeMedia) {
        this.emit("chat.outbound.update", {
          agent: this.agent,
          key: envelope.id,
          state: "error",
          erreur: raison,
        });
      }
    };

    // IMAGE SORTANTE (D2, 09/09) - RESOLUE AVANT DE TRACER L'INTENTION.
    //
    // Le defaut mesure : un payload portant une image partait quand meme, le
    // texte seul arrivait, et la trace disait "sent". Le systeme enregistrait un
    // succes COMPLET pour une livraison PARTIELLE - ce n'est pas "l'image s'est
    // perdue", c'est "la trace ment", et c'est pire, parce que plus personne ne
    // vient regarder. Enveloppe 01870b2d du 09/09 : attachments porte, trace
    // "sent" avec telegram_message_id 177, Matteo n'a jamais recu la photo.
    //
    // La regle est donc : si le payload DEMANDE une image et qu'on ne peut pas
    // la livrer, l'envoi ECHOUE, bruyamment, sans trace "sent" et sans ack bus.
    // Le message reste en inbox et le defaut est visible. On ne degrade jamais
    // en silence vers un texte seul.
    //
    // La resolution passe AVANT #trace(sending) pour ne pas laisser derriere un
    // enregistrement d'intention fantome qu'un restart rejouerait en "doublon
    // possible" alors qu'aucun octet n'est jamais parti.
    // Le levier coupe la resolution ENTIERE, pas seulement l'envoi : le silence
    // du 09/09 avait deux faces (une image resolvable ignoree, et une forme non
    // supportee ignoree) et toutes deux finissaient en texte seul trace "sent".
    // Un levier qui n'en restaurerait qu'une laisserait l'autre sans vecteur.
    // VERROU DE DESTINATION #3 : DERNIER REMPART, LE CHAT DOIT ETRE APPAIRE.
    //
    // Les verrous #1 (agent = son connecteur) et #2 (chat_id d'agent ignore)
    // vivent dans le superviseur, au routage. Celui-ci vit ICI, au bord du
    // reseau, et il est deliberement redondant : c'est la DERNIERE ligne avant
    // que des octets partent chez quelqu'un. Si une resolution future se trompe,
    // ou si un chemin d'envoi neuf oublie de passer par le routage, un chat
    // jamais appaire reste injoignable.
    //
    // Mesure du 09/09 : `isPaired` n'etait appele QUE sur les chemins entrants
    // et les decisions de callback - zero occurrence dans tout deliverOut. Le
    // connecteur envoyait donc sans jamais regarder a qui.
    // Levier de falsification : verrou-sortie-sans-pairage.
    if (p.chat_id != null && !this.isPaired(p.chat_id) && !sabotaged("verrou-sortie-sans-pairage")) {
      echecMedia(`destination refusee : le chat ${p.chat_id} n'est pas appaire`);
      throw refusPermanent(
        `envoi refuse : le chat ${p.chat_id} n'est pas appaire a ce connecteur. ` +
          `Rien n'a ete envoye.`
      );
    }

    // AMBIGUITE REFUSEE PLUTOT QUE TRANCHEE EN SILENCE. Un payload portant a la
    // fois `document` et `image` ne dit pas ce qu'il veut envoyer ; choisir a la
    // place de l'appelant enverrait l'un et perdrait l'autre sans le dire -
    // exactement la livraison partielle muette que D2 a fermee.
    if (p?.document && p?.image) {
      echecMedia("payload ambigu : document ET image");
      throw refusPermanent(
        "payload ambigu : `document` ET `image` presents. Envoie l'un OU l'autre, " +
          "en deux messages si tu veux les deux."
      );
    }

    // Levier document-sortant-muet : le document est ignore et l'envoi retombe
    // sur le texte seul, puis se trace "sent" - la livraison partielle muette
    // que D2 a fermee, transposee au nouveau type de contenu. La garantie doit
    // valoir pour les fichiers comme elle vaut pour les images.
    const doc = sabotaged("document-sortant-muet") ? null : this.#resoudreDocumentSortant(p);
    if (doc && !doc.ok) { echecMedia(doc.raison); throw refusPermanent(doc.raison); }

    const img = sabotaged("photo-sortante-muette") ? null : this.#resoudreImageSortante(p);
    if (img && !img.ok) {
      // Lance plutot que d'emettre soi-meme : deliverToConnector attrape, et le
      // bus n'est PAS ack tant que le refus n'a pas ete trace. `permanent` dit
      // que ce refus porte sur le CONTENU : il sera identique au prochain essai,
      // donc on ne le rejouera pas indefiniment (message poison).
      echecMedia(img.raison);
      throw refusPermanent(img.raison);
    }

    const attempt = seen ? (seen.attempts ?? 1) + 1 : 1;
    this.#trace({
      envelope_id: envelope.id,
      status: "sending",
      attempts: attempt,
      ts: new Date().toISOString(),
    });

    let result;
    if (p.action === "approval-request") {
      // Push d'approbation : le contenu exact du message est construit ici
      // a partir de la demande, pas transporte dans l'enveloppe (une seule
      // source de verite pour la commande affichee).
      const entry = this.lookupApproval?.(p.approval_id);
      if (!entry) {
        this.emit("channel.error", {
          connector: this.slug,
          stage: "push-approval",
          message: `demande introuvable: ${p.approval_id}`,
        });
        this.bus.ack(this.slug, envelope.id);
        return { skipped: true };
      }
      const pushed = await this.pushApproval(entry);
      this.#trace({
        envelope_id: envelope.id,
        status: "sent",
        attempts: attempt,
        kind: "approval-request",
        approval_id: p.approval_id,
        ts: new Date().toISOString(),
      });
      this.bus.ack(this.slug, envelope.id);
      return { sent: true, ...pushed };
    }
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
    } else if (doc) {
      // Un fichier nomme par CHEMIN part en sendDocument, meme si c'est une
      // image : Matteo demande "envoie-moi ce fichier", pas "envoie-moi une
      // vignette", et sendPhoto recompresse (une capture y perd son texte fin).
      // La voie `image.ref` (poste_capture), elle, garde sendPhoto et son rendu
      // en ligne - les deux voies coexistent et ne veulent pas dire la meme chose.
      const legende = (p.text ?? "").slice(0, 1024);
      result = await this.api.sendDocument({
        chatId: p.chat_id,
        bytes: doc.bytes,
        filename: doc.filename,
        mimeType: doc.mimeType,
        caption: legende || undefined,
        replyToMessageId: p.reply_to_message_id,
      });
      if ((p.text ?? "").length > 1024) {
        await this.api.sendMessage({ chatId: p.chat_id, text: p.text.slice(1024) });
      }
    } else if (img) {
      // La legende Telegram est bornee a 1024 caracteres : au-dela l'API refuse
      // TOUT l'envoi. Un texte plus long part donc en message separe APRES la
      // photo, plutot que de faire echouer la livraison de l'image.
      const legende = (p.text ?? "").slice(0, 1024);
      result = await this.api.sendPhoto({
        chatId: p.chat_id,
        bytes: img.bytes,
        filename: img.filename,
        mimeType: img.mimeType,
        caption: legende || undefined,
        replyToMessageId: p.reply_to_message_id,
      });
      if ((p.text ?? "").length > 1024) {
        await this.api.sendMessage({ chatId: p.chat_id, text: p.text.slice(1024) });
      }
    } else {
      // sabotage photo-sortante-muette : on retombe ICI alors qu'une image etait
      // demandee -> texte seul, puis trace "sent". C'est exactement le defaut du
      // 09/09, remis en place pour que le vecteur qui exige "une livraison
      // partielle echoue" ait quelque chose a faire rougir.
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
    // ISSUE DU MEDIA : "envoye", et seulement ICI - apres que l'API a confirme.
    // La vignette n'est jointe que pour une IMAGE : le connecteur a ses octets
    // sous la main (il vient de les resoudre du magasin, taille bornee par le
    // magasin lui-meme). Un DOCUMENT peut peser 50 Mo : il ne traverse jamais
    // vers l'ecran, son chip porte le nom et la taille, pas le contenu.
    if (suitLeMedia) {
      this.emit("chat.outbound.update", {
        agent: this.agent,
        key: envelope.id,
        state: "sent",
        ...(img ? { dataUri: `data:${img.mimeType};base64,${img.bytes.toString("base64")}` } : {}),
        ...(doc ? { taille: doc.bytes.length, mime: doc.mimeType } : {}),
      });
    }
    // ack bus seulement apres envoi confirme
    this.bus.ack(this.slug, envelope.id);
    return { sent: true, attempts: attempt };
  }

  // ---------- boucle de polling / sante ----------

  /** Traite les taps et mots-cles collectes par handleUpdates (asynchrone). */
  async drainDecisions() {
    const cbs = this.pendingCallbacks ?? [];
    this.pendingCallbacks = [];
    for (const cq of cbs) {
      try {
        await this.handleCallbackQuery(cq);
      } catch (e) {
        this.emit("channel.error", {
          connector: this.slug,
          stage: "callback",
          message: String(e?.message || e),
        });
      }
    }
    const kws = this.pendingKeywords ?? [];
    this.pendingKeywords = [];
    for (const { kw, message } of kws) {
      this.#restorePushed();
      const rec = [...this.pushed.entries()].find(([sid]) =>
        sid.startsWith(kw.short_id)
      );
      if (!rec) continue;
      // meme exigence que pour un tap : lire n'est pas decider
      if (!this.isApprover(message.from?.id)) {
        this.emit("security.unauthorized-decision", {
          connector: this.slug,
          chat_id: message.chat?.id,
          user_id: message.from?.id,
          reason: "mot-cle de decision d'un utilisateur non approbateur",
        });
        continue;
      }
      const res = await this.onDecision({
        approval_id: rec[1].approval_id,
        decision: kw.action === "approve" ? "approved" : "denied",
        by: "telegram",
        scope: kw.scope,
        note: "fallback mot-cle",
      });
      if (res.ok) {
        await this.#finalizeMessage(
          rec[1],
          kw.action === "approve" ? "approved" : "denied",
          "telegram"
        );
        this.pushed.delete(rec[0]);
        this.#writeJson("pushed.json", Object.fromEntries(this.pushed));
      }
    }
  }

  async pollOnce() {
    try {
      // Abandonnable : stop() coupe le long-poll EN VOL. Sans cela, une
      // relance immediate ferait un conflit 409 (deux getUpdates sur le meme
      // jeton) pendant jusqu'a 25 s.
      this.pollAbort = new AbortController();
      const updates = await this.api.getUpdates({
        offset: this.offset,
        signal: this.pollAbort.signal,
      });
      this.consecutiveErrors = 0;
      this.lastHeartbeat = new Date().toISOString();
      const n = this.handleUpdates(updates ?? []);
      if (n > 0) this.lastMessageAt = this.lastHeartbeat;
      await this.drainDecisions();
      this.emit("channel.heartbeat", {
        connector: this.slug,
        ts: this.lastHeartbeat,
        delivered: n,
      });
      return n;
    } catch (e) {
      // Un abort declenche par stop() est un arret demande, pas une panne :
      // ni compteur, ni evenement d'erreur.
      if (e?.name === "AbortError") throw e;
      this.consecutiveErrors++;
      if (e.code === 409) {
        // 409 = un AUTRE process fait getUpdates sur ce token. Diagnostic
        // explicite, pas de bouton kill : le concurrent peut tourner sur une
        // autre machine, on ne peut pas le tuer de maniere fiable.
        this.lastError = {
          at: new Date().toISOString(),
          stage: "conflit",
          message:
            "un autre process interroge ce bot sur le meme jeton (409) : les messages peuvent partir chez lui",
        };
        this.emit("channel.conflict", {
          connector: this.slug,
          message:
            "Un autre process interroge ce bot (peut-etre sur une autre machine). " +
            "Arretez-le manuellement : Roster ne peut pas le tuer a distance.",
        });
      } else {
        this.lastError = {
          at: new Date().toISOString(),
          stage: "poll",
          message: String(e?.message || e),
        };
        this.emit("channel.error", {
          connector: this.slug,
          stage: "poll",
          message: String(e?.message || e),
        });
      }
      throw e;
    }
  }

  /**
   * Worker STT : boucle CONCURRENTE de la boucle de poll. La transcription est
   * un PROCESS ENFANT (berlioz-stt) et le download est du reseau : leurs await
   * rendent la main a l'event loop, donc pollOnce continue de battre pendant
   * les ~2,5 min de transcription. Un seul job a la fois (processSttOnce garde
   * sttBusy). Detachee dans start(), s'arrete avec this.running.
   */
  async #sttWorkerLoop() {
    while (this.running) {
      let did = false;
      try {
        did = await this.processSttOnce();
      } catch {
        did = false;
      }
      // Rien a faire -> on attend le plancher avant de re-sonder la file. Un
      // job traite -> on enchaine immediatement (drain de la file).
      if (!did && this.running) {
        await new Promise((r) => setTimeout(r, this.intervalMs ?? 1000));
      }
    }
  }

  async start() {
    this.running = true;
    // Worker STT detache : tourne EN PARALLELE de la boucle de poll, jamais
    // dans la meme sequence (sinon 2,5 min de transcription bloqueraient le
    // poll et le heartbeat -> connecteur declare mort a 78 s).
    this.#sttWorkerLoop();
    while (this.running) {
      const t0 = Date.now();
      try {
        await this.pollOnce();
      } catch {
        // Arret demande pendant le poll en vol : sortie propre, pas une panne.
        if (!this.running) return;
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
      // Plancher de cadence : le vrai getUpdates tient la ligne 25 s, mais
      // un transport instantane (mock, erreur immediate) ferait une boucle
      // chaude. Un tour instantane attend le plancher avant le suivant.
      if (this.running && Date.now() - t0 < 500) {
        await new Promise((r) => setTimeout(r, this.intervalMs ?? 1000));
      }
    }
  }

  stop() {
    this.running = false;
    // Deux declencheurs de liberation : le drapeau ET la coupure du poll en
    // vol. Sans l'abort, le long-poll (25 s) survivrait a l'arret et une
    // relance immediate se heurterait a un conflit 409 sur le meme jeton.
    this.pollAbort?.abort();
  }
}
