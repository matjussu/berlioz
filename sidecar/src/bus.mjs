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
import { sabotaged } from "./sabotage.mjs";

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
  // CONTRACT v0.5 - verdict de detclau sur une livraison. Ni HUB_ONLY ni
  // DISPATCH_ONLY : il nait d'une publication normale (comme un retour), il
  // n'est ni une decision du hub ni un ordre. Son payload transite VERBATIM
  // par bus.publish, sans liste blanche (precedent head_sha sur order-done).
  "verdict",
  // CONTRACT v0.1 - types canal (connecteurs)
  "channel-in",
  "channel-out",
  // CONTRACT v0.1 - types approbation (hub)
  "approval-request",
  "approval-response",
];

// Types que SEUL le hub peut emettre, via le publisher interne du
// supervisor. Aucun agent, aucun connecteur, aucun appel RPC ne doit
// pouvoir en fabriquer : une decision forgee vaudrait contournement complet
// du centre d'approbation (vecteur A6).
export const HUB_ONLY_TYPES = ["approval-request", "approval-response"];

// Types qui ne naissent QUE d'une porte de domaine, jamais d'une publication
// brute. Meme forme que HUB_ONLY_TYPES, et pour la meme raison : la publication
// brute ne verifie ni qui emet ni ce que porte le payload.
//
// Mesure du 01/08 (commit dc32278, relecture de la spec 2.3) : n'importe quel
// appelant du verbe RPC `bus.publish` pouvait poser un `order` en CHOISISSANT
// son `from` et son `order_id`. Relevee sur un espace neuf : from "jarvis"
// accepte tel quel, order_id "force-par-bus-publish" accepte tel quel, l'ordre
// apparait dans `order.list`. Deux consequences, et la seconde est la pire :
//
//   - l'emetteur pouvait etre usurpe, alors que le canal ENFANT imposait deja
//     le `from` depuis l'identite du canal (vecteur C1) ;
//   - `ordersFromBus` indexe par `order_id` et la derniere pose gagne
//     (aggregate.mjs:92). Choisir l'identifiant, c'est pouvoir REECRIRE
//     l'ordre d'un autre.
//
// Les RETOURS (order-ack, order-blocked, order-unblock, order-done) ne sont
// PAS dans cette liste : ils repondent a un ordre, ils n'en creent pas. Les
// fermer casserait le lot 4 sans rien proteger.
export const DISPATCH_ONLY_TYPES = ["order"];

export function validateEnvelope(env) {
  if (typeof env !== "object" || env === null) return "enveloppe non-objet";
  const keys = Object.keys(env);
  for (const k of ENVELOPE_KEYS) {
    if (!keys.includes(k)) return `champ manquant: ${k}`;
  }
  for (const k of keys) {
    if (!ENVELOPE_KEYS.includes(k)) return `champ hors enveloppe interdit: ${k}`;
  }
  // sabotage verdict-type-absent : "verdict" quitte les types acceptes ->
  // validateEnvelope, que bus.publish appelle, le REFUSE (levier VERDICT-TYPE :
  // "refus au publish").
  const typesAcceptes = sabotaged("verdict-type-absent") ? TYPES.filter((t) => t !== "verdict") : TYPES;
  if (!typesAcceptes.includes(env.type)) return `type inconnu: ${env.type}`;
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

/**
 * Le bus ne connait que des PARTICIPANTS, pas des agents. Un participant est
 * tout ce qui peut emettre et recevoir : un agent (process fork), un
 * connecteur de canal (tg:<nom>), ou un service interne du supervisor (hub
 * d'approbation). Chacun declare ou vit son dossier bus ; le bus n'a aucune
 * connaissance de la disposition du workspace.
 */
export const PARTICIPANT_KINDS = ["agent", "connector", "service"];

export class Bus {
  /**
   * @param {string} workspaceDir racine du workspace (~/AgentDesk)
   * @param {(slug: string, envelope: object) => void} notify callback de
   *        livraison vers un abonne (appele APRES persistance)
   */
  constructor(workspaceDir, notify, onPublish) {
    this.workspaceDir = workspaceDir;
    this.notify = notify;
    // appele APRES persistance pour TOUTE enveloppe, meme si le
    // destinataire n'est pas abonne : l'etat change a la publication, pas
    // a la livraison.
    this.onPublish = onPublish ?? (() => {});
    this.subscribers = new Set();
    this.participants = new Map(); // slug -> {kind, dir}
  }

  /**
   * Enregistre un participant et cree son dossier bus si besoin.
   * @param {string} slug identite bus (agent: "main", canal: "tg:jarvis",
   *        service: "hub")
   * @param {{kind: string, dir: string}} opts `dir` = dossier RACINE du
   *        participant (le bus y cree/lit un sous-dossier `bus/`)
   */
  register(slug, { kind, dir }) {
    if (!PARTICIPANT_KINDS.includes(kind))
      throw new Error(`kind de participant inconnu: ${kind}`);
    fs.mkdirSync(path.join(dir, "bus"), { recursive: true });
    for (const f of ["inbox.jsonl", "outbox.jsonl"]) {
      const p = path.join(dir, "bus", f);
      if (!fs.existsSync(p)) fs.writeFileSync(p, "");
    }
    this.participants.set(slug, { kind, dir });
    return { slug, kind, dir };
  }

  isRegistered(slug) {
    return this.participants.has(slug);
  }

  listParticipants() {
    return [...this.participants.entries()].map(([slug, p]) => ({ slug, ...p }));
  }

  /** Dossier bus d'un participant. Ancien nom : agentBusDir. */
  busDir(slug) {
    const p = this.participants.get(slug);
    if (!p) throw new Error(`participant inconnu: ${slug}`);
    return path.join(p.dir, "bus");
  }

  cursorPath(slug) {
    return path.join(this.busDir(slug), "cursor.json");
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
    if (!this.participants.has(envelope.to))
      throw new Error(`destinataire inconnu: ${envelope.to}`);
    const line = JSON.stringify(envelope) + "\n";
    // 1. persistance (outbox emetteur si enregistre, inbox destinataire)
    if (this.participants.has(envelope.from)) {
      fs.appendFileSync(path.join(this.busDir(envelope.from), "outbox.jsonl"), line);
    }
    fs.appendFileSync(path.join(this.busDir(envelope.to), "inbox.jsonl"), line);
    // Etat d'abonnement CAPTURE AVANT onPublish. onPublish a un EFFET DE BORD :
    // le supervisor y demarre a froid un destinataire ARRETE (maybeDemarrerParPair
    // -> startAgent -> bus.subscribe), et ce subscribe redelivre deja l'enveloppe
    // fraiche via deliverPending (c'est la livraison du cold-start). Si on relisait
    // subscribers.has APRES onPublish, ce destinataire tout juste abonne serait
    // AUSSI notifie ici -> l'agent recevrait le message DEUX fois (mesure 17/09 :
    // cold-start jarvis/gemimi injectes 2x, 1:1 avec les demarre-par-pair). On ne
    // pousse donc qu'aux abonnes DEJA vivants a l'entree du publish ; un nouvel
    // abonne est servi par son propre subscribe. Un arrete non demarre (plafond)
    // reste en inbox (persist-then-notify) et part a son prochain start : zero perte.
    const dejaAbonne = this.subscribers.has(envelope.to);
    this.onPublish(envelope);
    // sabotage cold-start-double-livraison : on relit l'etat APRES onPublish (le
    // bug d'avant le fix) -> un cold-start abonne le destinataire pendant onPublish,
    // il est donc notifie ICI en plus de sa redelivrance -> livraison en double, et
    // le test "livraison unique au cold-start" doit alors ROUGIR (regle 9).
    const notifiable = sabotaged("cold-start-double-livraison")
      ? this.subscribers.has(envelope.to)
      : dejaAbonne;
    // 2. notification (uniquement si le destinataire etait DEJA abonne a l'entree)
    if (notifiable) {
      this.notify(envelope.to, envelope);
    }
    return envelope.id;
  }

  /**
   * Abonne un participant : redelivre immediatement tout message de son
   * inbox non acke (redelivery post-restart, at-least-once), puis notifie en
   * continu les nouvelles publications.
   */
  subscribe(slug) {
    if (!this.participants.has(slug))
      throw new Error(`participant inconnu: ${slug}`);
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
    // sabotage v2-no-cursor : le curseur n'est jamais persiste
    if (sabotaged("v2-no-cursor")) return { acked: false, count: 0 };
    const acked = this.ackedIds(slug);
    acked.add(id);
    fs.writeFileSync(
      this.cursorPath(slug),
      JSON.stringify({ acked_ids: [...acked] }, null, 2) + "\n"
    );
    return { acked: true, count: acked.size };
  }

  /**
   * Enveloppes non ackees, SANS notification. Permet a l'appelant de les
   * traiter en LOT plutot que de les recevoir une par une (regroupement au
   * demarrage : une injection par message consommerait un tour par message).
   */
  pendingFor(slug) {
    const inbox = path.join(this.busDir(slug), "inbox.jsonl");
    if (!fs.existsSync(inbox)) return [];
    const acked = this.ackedIds(slug);
    const seen = new Set();
    const out = [];
    for (const raw of fs.readFileSync(inbox, "utf8").split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      const env = JSON.parse(line);
      if (acked.has(env.id) || seen.has(env.id)) continue;
      seen.add(env.id);
      out.push(env);
    }
    return out;
  }

  /**
   * Retrouve une enveloppe DEJA RECUE par un participant, par son id.
   *
   * Lit l'inbox PERSISTE, pas un cache memoire : c'est ce qui permet de
   * resoudre un routage apres un redemarrage du superviseur. Une
   * correspondance qui ne vivrait qu'en memoire disparaitrait au restart et
   * casserait le retour en silence - un etat de routage qui ne survit pas a
   * l'evenement qui l'a cree.
   *
   * L'ack ne l'efface pas : un message acke reste dans l'inbox, seul le
   * curseur avance. Une reponse tardive reste donc resolvable.
   */
  trouverRecue(slug, id) {
    if (!id) return null;
    const inbox = path.join(this.busDir(slug), "inbox.jsonl");
    if (!fs.existsSync(inbox)) return null;
    for (const raw of fs.readFileSync(inbox, "utf8").split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      const env = JSON.parse(line);
      if (env.id === id) return env;
    }
    return null;
  }

  /** Redelivre les messages inbox non ackes. Retourne le nombre livre. */
  deliverPending(slug) {
    const inbox = path.join(this.busDir(slug), "inbox.jsonl");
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
