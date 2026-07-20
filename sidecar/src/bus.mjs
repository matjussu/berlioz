// Bus de coordination - COUCHE MOCKEE (POC).
// Le protocole inter-agents n'est PAS implemente ici : on expose seulement
// la surface d'API prevue par CONTRACT.md (validation d'enveloppe +
// persist-then-notify vers les JSONL), sans curseur, sans redelivery,
// sans consommation cote agent. Voir CONTRACT.md a la racine du repo.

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
];

export function validateEnvelope(env) {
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

export function makeEnvelope({ from, to, type, payload, replyTo = null }) {
  return {
    id: crypto.randomUUID(),
    ts: new Date().toISOString(),
    from,
    to,
    type,
    reply_to: replyTo,
    payload,
  };
}

// Persist-then-notify minimal : ecrit outbox emetteur + inbox destinataire.
// La notification effective du destinataire est un no-op dans ce POC.
export function publish(workspaceDir, envelope) {
  const err = validateEnvelope(envelope);
  if (err) throw new Error(`enveloppe invalide: ${err}`);
  const line = JSON.stringify(envelope) + "\n";
  const outbox = path.join(workspaceDir, "agents", envelope.from, "bus", "outbox.jsonl");
  const inbox = path.join(workspaceDir, "agents", envelope.to, "bus", "inbox.jsonl");
  fs.appendFileSync(outbox, line);
  fs.appendFileSync(inbox, line);
  // TODO (hors POC) : notification abonnee, curseur par agent, redelivery.
  return envelope.id;
}
