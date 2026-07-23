// Hub d'approbation : service INTERNE du supervisor (participant bus de kind
// "service", slug reserve "hub"). Il n'est jamais un process enfant.
//
// SECURITE (vecteur A6, meme exigence que C1) : le hub signe ses
// approval-response via un publisher INTERNE, appele en process. Ce chemin
// n'est atteignable par aucun canal IPC d'enfant. La regle "le from est
// impose par l'identite du canal emetteur" reste absolue pour tout ce qui
// vient d'un enfant ; le hub n'emprunte simplement jamais ce chemin.
// Corollaire applique ici : toute approval-response qui arrive par le
// chemin des agents est rejetee ET tracee comme incident, meme si son
// contenu semble correct.

import { sabotaged } from "../sabotage.mjs";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { makeEnvelope } from "../bus.mjs";
import { findMatchingRule, isOverlyBroad, suggestRule } from "./rules.mjs";

export const HUB_SLUG = "hub";
export const DEFAULT_SESSION_TIMEOUT_MS = 15 * 60 * 1000; // deny propre
export const DEFAULT_EXPIRY_MS = 24 * 60 * 60 * 1000; // demande retiree de la file

export class ApprovalHub {
  /**
   * @param {object} opts
   * @param {string} opts.dir dossier du service (services/hub)
   * @param {string} opts.workspaceDir
   * @param {import('../bus.mjs').Bus} opts.bus
   * @param {(envelope: object) => void} opts.publishInternal publisher
   *        INTERNE : signe from="hub". Fourni par le supervisor, jamais
   *        expose aux enfants.
   * @param {(evt: string, params: object) => void} opts.emit
   */
  constructor({ dir, workspaceDir, bus, publishInternal, emit, now = () => Date.now() }) {
    this.dir = dir;
    this.workspaceDir = workspaceDir;
    this.bus = bus;
    this.publishInternal = publishInternal;
    this.emit = emit ?? (() => {});
    this.now = now;
    this.timers = new Map(); // approval_id -> Timeout
    fs.mkdirSync(dir, { recursive: true });
  }

  // ---------- persistance ----------

  get queueFile() {
    return path.join(this.dir, "queue.json");
  }

  get auditFile() {
    return path.join(this.dir, "audit.jsonl");
  }

  allowrulesFile(agent) {
    return path.join(this.workspaceDir, "agents", agent, "allowrules.json");
  }

  readQueue() {
    if (!fs.existsSync(this.queueFile)) return {};
    return JSON.parse(fs.readFileSync(this.queueFile, "utf8"));
  }

  writeQueue(q) {
    fs.writeFileSync(this.queueFile, JSON.stringify(q, null, 2) + "\n");
  }

  audit(entry) {
    fs.appendFileSync(
      this.auditFile,
      JSON.stringify({ ts: new Date(this.now()).toISOString(), ...entry }) + "\n"
    );
  }

  readRules(agent) {
    const p = this.allowrulesFile(agent);
    if (!fs.existsSync(p)) return { rules: [] };
    return JSON.parse(fs.readFileSync(p, "utf8"));
  }

  writeRules(agent, data) {
    fs.mkdirSync(path.dirname(this.allowrulesFile(agent)), { recursive: true });
    fs.writeFileSync(this.allowrulesFile(agent), JSON.stringify(data, null, 2) + "\n");
  }

  // ---------- demandes ----------

  /**
   * Un agent demande l'autorisation d'utiliser un outil. Retourne soit une
   * auto-approbation immediate (regle always), soit la demande mise en file.
   */
  request({ agent, tool, target, action_kind, title, context, cwd, risk }) {
    // 1. regle "always" deja accordee ? -> auto-approbation SANS remontee file
    const rules = this.readRules(agent);
    const hit = findMatchingRule(rules.rules, { tool, target });
    if (hit) {
      const usage = (hit.uses ?? 0) + 1;
      hit.uses = usage;
      hit.last_used = new Date(this.now()).toISOString();
      this.writeRules(agent, rules);
      this.audit({
        event: "auto-approved",
        agent,
        tool,
        target,
        rule: hit.rule,
        uses: usage,
      });
      this.emit("approval.auto", { agent, tool, target, rule: hit.rule });
      return { decision: "approved", auto: true, rule: hit.rule };
    }

    // 2. sinon : demande en file
    const approvalId = crypto.randomUUID();
    const createdAt = this.now();
    const entry = {
      approval_id: approvalId,
      agent,
      tool,
      target: target ?? null,
      action_kind: action_kind ?? "other",
      title: title ?? `${tool} ${target ?? ""}`.trim(),
      command: target ?? null,
      cwd: cwd ?? null,
      risk: risk ?? "medium",
      context: context ?? null,
      created_at: new Date(createdAt).toISOString(),
      expires_at: new Date(createdAt + DEFAULT_EXPIRY_MS).toISOString(),
      scope_suggestion: suggestRule({ tool, target }),
      status: "pending",
    };
    const q = this.readQueue();
    q[approvalId] = entry;
    this.writeQueue(q);
    this.audit({ event: "requested", ...entry });

    // enveloppe bus (tracabilite : la demande existe aussi sur le bus)
    this.publishInternal(
      makeEnvelope({
        from: HUB_SLUG,
        to: agent,
        type: "approval-request",
        payload: {
          approval_id: approvalId,
          action_kind: entry.action_kind,
          title: entry.title,
          command: entry.command,
          cwd: entry.cwd,
          risk: entry.risk,
          context: entry.context,
          expires_at: entry.expires_at,
          scope_suggestion: entry.scope_suggestion,
        },
      })
    );
    this.scheduleExpiry(entry);
    this.emit("approval.requested", {
      approval_id: approvalId,
      agent,
      title: entry.title,
      risk: entry.risk,
    });
    return { decision: "pending", approval_id: approvalId, entry };
  }

  /** File triee par risque puis anciennete (spec section 3). */
  list({ status = "pending" } = {}) {
    const order = { high: 0, medium: 1, low: 2 };
    return Object.values(this.readQueue())
      .filter((e) => (status ? e.status === status : true))
      .sort(
        (a, b) =>
          (order[a.risk] ?? 1) - (order[b.risk] ?? 1) ||
          a.created_at.localeCompare(b.created_at)
      );
  }

  /**
   * Decision humaine. `by` doit etre une source de confiance. Une decision
   * relayee par un agent n'a aucune valeur (spec section 4) et n'atteint
   * jamais cette methode : le supervisor rejette en amont toute
   * approval-response venue d'un enfant.
   *
   * "mobile" ajoute le 22/07 avec les verbes d'action a distance. C'est un
   * ELARGISSEMENT d'un ensemble ferme, donc une decision, pas un detail :
   *   - il est NOMME et non fondu dans "ui" - sinon une decision prise depuis
   *     le telephone serait indistinguable d'une decision prise au poste, et
   *     `decided_by` cesserait de repondre a "d'ou est venue cette
   *     autorisation" ;
   *   - il n'est atteignable que derriere le SECOND NIVEAU (un appareil
   *     autorise a agir, fenetre bornee, revocable) ;
   *   - le telephone ne peut pas se declarer "ui" : `by` est impose par le
   *     transport, jamais lu dans la charge utile.
   */
  static SOURCES_FIABLES = ["ui", "telegram", "mobile"];

  decide({ approval_id, decision, by, scope = "once", note = null }) {
    if (!["approved", "denied"].includes(decision))
      throw new Error(`decision invalide: ${decision}`);
    if (!ApprovalHub.SOURCES_FIABLES.includes(by))
      throw new Error(`source de decision non fiable: ${by}`);
    const q = this.readQueue();
    const entry = q[approval_id];
    if (!entry) throw new Error(`demande inconnue: ${approval_id}`);
    if (entry.status !== "pending")
      throw new Error(`demande deja ${entry.status}: ${approval_id}`);

    entry.status = decision;
    entry.decided_at = new Date(this.now()).toISOString();
    entry.decided_by = by;
    entry.scope = scope;
    entry.note = note;
    q[approval_id] = entry;
    this.writeQueue(q);
    this.clearTimer(approval_id);

    // scope "always" -> regle persistee (revocable)
    if (decision === "approved" && scope === "always") {
      const rules = this.readRules(entry.agent);
      const rule = entry.scope_suggestion;
      if (!rules.rules.some((r) => r.rule === rule)) {
        rules.rules.push({
          rule,
          created_at: new Date(this.now()).toISOString(),
          created_from: approval_id,
          overly_broad: isOverlyBroad(rule),
          uses: 0,
        });
        this.writeRules(entry.agent, rules);
        this.audit({ event: "rule-created", agent: entry.agent, rule, approval_id });
      }
    }

    this.audit({
      event: "decided",
      approval_id,
      agent: entry.agent,
      decision,
      by,
      scope,
      note,
    });

    // reponse signee par le publisher INTERNE (A6)
    this.publishInternal(
      makeEnvelope({
        from: HUB_SLUG,
        to: entry.agent,
        type: "approval-response",
        payload: { approval_id, decision, by, scope, note },
      })
    );
    this.emit("approval.decided", { approval_id, agent: entry.agent, decision, by });
    return entry;
  }

  // ---------- expiration ----------

  scheduleExpiry(entry) {
    const delay = new Date(entry.expires_at).getTime() - this.now();
    if (delay <= 0) return this.expire(entry.approval_id);
    const t = setTimeout(() => this.expire(entry.approval_id), delay);
    t.unref?.();
    this.timers.set(entry.approval_id, t);
  }

  clearTimer(id) {
    const t = this.timers.get(id);
    if (t) clearTimeout(t);
    this.timers.delete(id);
  }

  expire(approval_id) {
    const q = this.readQueue();
    const entry = q[approval_id];
    if (!entry || entry.status !== "pending") return null;
    entry.status = "expired";
    entry.decided_at = new Date(this.now()).toISOString();
    q[approval_id] = entry;
    this.writeQueue(q);
    this.clearTimer(approval_id);
    this.audit({ event: "expired", approval_id, agent: entry.agent });
    this.publishInternal(
      makeEnvelope({
        from: HUB_SLUG,
        to: entry.agent,
        type: "approval-response",
        payload: {
          approval_id,
          decision: "expired",
          by: "ui",
          scope: "once",
          note: "delai depasse",
        },
      })
    );
    // rappel J+1 au proprietaire (regle re-ping encodee)
    this.emit("approval.expired", {
      approval_id,
      agent: entry.agent,
      title: entry.title,
      reminder: `Demande "${entry.title}" de ${entry.agent} expiree sans reponse.`,
    });
    return entry;
  }

  /**
   * RECONSTRUCTION des timers au demarrage : sans cela, plus rien n'expire
   * apres un restart du supervisor.
   */
  restoreTimers() {
    let restored = 0;
    let expiredNow = 0;
    for (const entry of Object.values(this.readQueue())) {
      if (entry.status !== "pending") continue;
      if (new Date(entry.expires_at).getTime() <= this.now()) {
        this.expire(entry.approval_id);
        expiredNow++;
      } else {
        this.scheduleExpiry(entry);
        restored++;
      }
    }
    return { restored, expired_at_boot: expiredNow };
  }

  revokeRule(agent, rule) {
    // sabotage : on annonce la revocation sans la faire. C'est le seul
    // moyen de prouver que le vecteur mesure la CESSATION DE L'EFFET et non
    // la disparition d'une ligne dans un affichage.
    if (sabotaged("regle-revocation-de-facade")) {
      this.audit({ event: "rule-revoked", agent, rule });
      return { revoked: true };
    }
    const rules = this.readRules(agent);
    const before = rules.rules.length;
    rules.rules = rules.rules.filter((r) => r.rule !== rule);
    this.writeRules(agent, rules);
    this.audit({ event: "rule-revoked", agent, rule });
    return { revoked: before !== rules.rules.length };
  }
}
