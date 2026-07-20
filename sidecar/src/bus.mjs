// Bus de coordination Roster - implementation v0 conforme CONTRACT.md.
// Persist-then-notify : l'enveloppe est ecrite dans l'inbox.jsonl du
// destinataire AVANT toute notification. At-least-once : un message non
// acke est redelivre a chaque (re)subscribe (redelivery post-restart) ;
// les consommateurs dedupliquent sur id. Curseur par agent :
// bus/cursor.json = {"acked_ids": [...]}.
// Vecteurs V1-V4 du CONTRACT : sidecar/test-bus.mjs.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ENVELOPE_KEYS = ["id", "ts", "from", "to", "type", "reply_to", "payload"];
const TYPES = [
  "order",
  "order-ack",
  "order-blocked",
  "order-unblock",
  "order-done",
  "ping",
  "pong",
  "resume",
  "info",
  // CONTRACT v0.1 - types canal (connecteurs)
  "channel-in",
  "channel-out",
];

export function validateEnvelope(env) {
  if (typeof env !== "object" || env === null) return "enveloppe non-objet";
  const keys = Object.keys(env);
  for (const k of ENVELOPE_KEYS) {
    if (!keys.includes(k)) return `champ manquant: ${k}`;
  }
  for (const k of keys) {
    if (!ENVELOPE_KEYS.includes(k)) return `champ hors enveloppe interdit: ${k}`;
  }
  if (!TYPES.includes(env.type)) return `type inconnu: ${env.type}`;
  if (env.type === "order" && env.to === "*") return `to:"*" interdit pour order`;
  if (typeof env.payload !== "object" || env.payload === null)
    return "payload doit etre un objet";
  return null;
}

// Id DETERMINISTE (uuid5) : indispensable pour que le dedup fonctionne au
// retraitement d'un update Telegram apres crash (un uuid aleatoire creerait
// une nouvelle enveloppe a chaque rejeu). Namespace fixe du projet.
const ROSTER_NS = "6f4b1d9e-0d7a-4a2b-9c3e-8a5f1b2c3d4e";

export function deterministicId(...parts) {
  // uuid5 = sha1(namespace_bytes + name), variante RFC 4122
  const ns = Buffer.from(ROSTER_NS.replace(/-/g, ""), "hex");
  const hash = crypto
    .createHash("sha1")
    .update(Buffer.concat([ns, Buffer.from(parts.join(":"), "utf8")]))
    .digest();
  hash[6] = (hash[6] & 0x0f) | 0x50; // version 5
  hash[8] = (hash[8] & 0x3f) | 0x80; // variant RFC 4122
  const hex = hash.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function makeEnvelope({ from, to, type, payload, replyTo = null, id, ts }) {
  return {
    id: id ?? crypto.randomUUID(),
    ts: ts ?? new Date().toISOString(),
    from,
    to,
    type,
    reply_to: replyTo,
    payload: payload ?? {},
  };
}

export class Bus {
  /**
   * @param {string} workspaceDir racine du workspace (~/AgentDesk)
   * @param {(slug: string, envelope: object) => void} notify callback de
   *        livraison vers un abonne (appele APRES persistance)
   */
  constructor(workspaceDir, notify) {
    this.workspaceDir = workspaceDir;
    this.notify = notify;
    this.subscribers = new Set();
  }

  agentBusDir(slug) {
    return path.join(this.workspaceDir, "agents", slug, "bus");
  }

  cursorPath(slug) {
    return path.join(this.agentBusDir(slug), "cursor.json");
  }

  ackedIds(slug) {
    const p = this.cursorPath(slug);
    if (!fs.existsSync(p)) return new Set();
    return new Set(JSON.parse(fs.readFileSync(p, "utf8")).acked_ids ?? []);
  }

  /** Publie une enveloppe. Retourne son id. Persist-then-notify. */
  publish(envelope) {
    const err = validateEnvelope(envelope);
    if (err) throw new Error(`enveloppe invalide: ${err}`);
    const inboxDir = this.agentBusDir(envelope.to);
    if (!fs.existsSync(inboxDir))
      throw new Error(`destinataire inconnu: ${envelope.to}`);
    const line = JSON.stringify(envelope) + "\n";
    // 1. persistance (outbox emetteur si connu, inbox destinataire)
    const outbox = path.join(this.agentBusDir(envelope.from), "outbox.jsonl");
    if (fs.existsSync(path.dirname(outbox))) fs.appendFileSync(outbox, line);
    fs.appendFileSync(path.join(inboxDir, "inbox.jsonl"), line);
    // 2. notification (uniquement si le destinataire est abonne)
    if (this.subscribers.has(envelope.to)) {
      this.notify(envelope.to, envelope);
    }
    return envelope.id;
  }

  /**
   * Abonne un agent : redelivre immediatement tout message de son inbox
   * non acke (redelivery post-restart, at-least-once), puis notifie en
   * continu les nouvelles publications.
   */
  subscribe(slug) {
    if (!fs.existsSync(this.agentBusDir(slug)))
      throw new Error(`agent inconnu: ${slug}`);
    this.subscribers.add(slug);
    const delivered = this.deliverPending(slug);
    return { subscribed: true, redelivered: delivered };
  }

  unsubscribe(slug) {
    this.subscribers.delete(slug);
    return { subscribed: false };
  }

  /** Ack un message : avance le curseur (le message ne sera plus redelivre). */
  ack(slug, id) {
    const acked = this.ackedIds(slug);
    acked.add(id);
    fs.writeFileSync(
      this.cursorPath(slug),
      JSON.stringify({ acked_ids: [...acked] }, null, 2) + "\n"
    );
    return { acked: true, count: acked.size };
  }

  /** Redelivre les messages inbox non ackes. Retourne le nombre livre. */
  deliverPending(slug) {
    const inbox = path.join(this.agentBusDir(slug), "inbox.jsonl");
    if (!fs.existsSync(inbox)) return 0;
    const acked = this.ackedIds(slug);
    let count = 0;
    for (const raw of fs.readFileSync(inbox, "utf8").split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      const env = JSON.parse(line);
      if (acked.has(env.id)) continue;
      this.notify(slug, env);
      count++;
    }
    return count;
  }
}
