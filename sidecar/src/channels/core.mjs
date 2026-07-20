// Couche COMMUNE aux connecteurs de canal.
//
// Extraite du connecteur Telegram existant, pas inventee a l'avance : ne
// contient que ce qui s'est revele reellement identique entre Telegram et
// Discord. Le TRANSPORT reste separe (polling long avec offset d'un cote,
// gateway WebSocket avec numero de sequence de l'autre) : une abstraction
// qui forcerait Discord dans le moule Telegram couterait plus cher que la
// duplication, et le point de divergence - les salons - est precisement
// celui qui porte la valeur.
//
// Ce qui EST commun, verifie sur les deux implementations :
//   - pairing d'une conversation (allowlist)
//   - separation LIRE / DECIDER (approbateurs declares)
//   - trace d'envoi sortante (anti-duplication)
//   - routage vers un agent (regle de conversation, defaut declare, sinon
//     non classe)

import fs from "node:fs";
import path from "node:path";

export const UNROUTED = "__non-route__";

/** Etat persiste d'un connecteur, quel que soit son transport. */
export class ChannelState {
  constructor(dir) {
    this.dir = dir;
  }

  file(name) {
    return path.join(this.dir, name);
  }

  readJson(name, fallback) {
    const p = this.file(name);
    if (!fs.existsSync(p)) return fallback;
    return JSON.parse(fs.readFileSync(p, "utf8"));
  }

  writeJson(name, data) {
    fs.writeFileSync(this.file(name), JSON.stringify(data, null, 2) + "\n");
  }

  // ---------- pairing ----------

  get allowlist() {
    return this.readJson("allowlist.json", {
      conversations: {},
      pending: {},
      approvers: [],
    });
  }

  isPaired(conversationId) {
    return Boolean(this.allowlist.conversations[String(conversationId)]);
  }

  addPending(conversationId, { name, userId }) {
    const list = this.allowlist;
    const key = String(conversationId);
    if (list.conversations[key] || list.pending[key]) return false;
    list.pending[key] = {
      name: name ?? null,
      user_id: userId ?? null,
      first_seen: new Date().toISOString(),
    };
    this.writeJson("allowlist.json", list);
    return true;
  }

  approvePairing(conversationId, { userId = null } = {}) {
    const list = this.allowlist;
    const key = String(conversationId);
    const pending = list.pending[key];
    list.conversations[key] = {
      name: pending?.name ?? null,
      paired_at: new Date().toISOString(),
    };
    delete list.pending[key];
    // le premier utilisateur appaire devient approbateur par defaut
    const uid = userId ?? pending?.user_id ?? null;
    list.approvers = list.approvers ?? [];
    if (uid !== null && !list.approvers.includes(uid)) list.approvers.push(uid);
    this.writeJson("allowlist.json", list);
    return list.conversations[key];
  }

  /**
   * LIRE n'est pas DECIDER. Un salon Discord comme un groupe Telegram peut
   * contenir plusieurs personnes : etre present ne donne pas le droit
   * d'approuver une action sensible.
   */
  isApprover(userId) {
    const approvers = this.allowlist.approvers ?? [];
    if (approvers.length === 0) return false; // refus par defaut
    return approvers.includes(userId);
  }

  addApprover(userId) {
    const list = this.allowlist;
    list.approvers = list.approvers ?? [];
    if (!list.approvers.includes(userId)) list.approvers.push(userId);
    this.writeJson("allowlist.json", list);
    return list.approvers;
  }

  // ---------- routage vers un agent ----------

  get routes() {
    return this.readJson("routes.json", { rules: {}, default_agent: null });
  }

  setRoute(conversationId, agent) {
    const r = this.routes;
    r.rules[String(conversationId)] = agent;
    this.writeJson("routes.json", r);
    return r;
  }

  setDefaultAgent(agent) {
    const r = this.routes;
    r.default_agent = agent;
    this.writeJson("routes.json", r);
    return r;
  }

  /**
   * Resout le destinataire SANS DEVINER (CONTRACT v0.3) :
   * regle de conversation, sinon defaut DECLARE, sinon non route.
   * Un defaut declare est une intention de l'utilisateur, pas une
   * deduction ; deduire sans declaration est interdit, y compris
   * "il n'existe qu'un seul agent donc c'est celui-la".
   */
  resolveAgent(conversationId) {
    const r = this.routes;
    const rule = r.rules[String(conversationId)];
    if (rule) return { agent: rule, reason: "regle-de-conversation" };
    if (r.default_agent) return { agent: r.default_agent, reason: "defaut-declare" };
    return { agent: UNROUTED, reason: "aucune-regle-ni-defaut" };
  }

  // ---------- trace d'envoi sortante ----------

  sentRecord(envelopeId) {
    const p = this.file("sent.jsonl");
    if (!fs.existsSync(p)) return null;
    let found = null;
    for (const line of fs.readFileSync(p, "utf8").split("\n")) {
      if (!line.trim()) continue;
      const rec = JSON.parse(line);
      if (rec.envelope_id === envelopeId) found = rec;
    }
    return found;
  }

  trace(rec) {
    fs.appendFileSync(this.file("sent.jsonl"), JSON.stringify(rec) + "\n");
  }
}

/** Cree l'arborescence commune d'un connecteur. */
export function ensureChannelDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of ["sent.jsonl"]) {
    const p = path.join(dir, f);
    if (!fs.existsSync(p)) fs.writeFileSync(p, "");
  }
  return dir;
}
