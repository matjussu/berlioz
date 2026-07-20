// agent-host : superviseur sidecar de Roster.
// Parle JSON-lines sur stdio avec le shell (Tauri ou script de test) et
// spawn 1 process enfant PAR agent (session Agent SDK isolee, restart
// individuel possible). Voir docs/SPEC-v0.md.
//
// Methodes POC : agent.start, agent.stop, agent.status, agent.list,
//                chat.send (le stream arrive en events "chat.stream").

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fork } from "node:child_process";
import { readJsonLines, makeWriter } from "./protocol.mjs";
import { Bus, makeEnvelope } from "./bus.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHILD_PATH = path.join(__dirname, "agent-child.mjs");
const WORKSPACE = process.env.ROSTER_WORKSPACE || path.join(os.homedir(), "AgentDesk");

const write = makeWriter(process.stdout);
const registry = new Map(); // slug -> {child, status, sessionId, startedAt, pid}

// Livraison bus -> agent. Garantie CONTRACT (section livraison) : une
// enveloppe destinee a un agent VIVANT declenche un tour (reveil). Si un tour
// est deja en cours, elle est mise en file et injectee a la fin de ce tour :
// on ne coupe jamais un tour actif, et rien n'attend une action humaine.
const bus = new Bus(WORKSPACE, (slug, envelope) => {
  write({ event: "bus.message", params: { agent: slug, envelope } });
  deliverToAgent(slug, envelope);
});

function deliverToAgent(slug, envelope) {
  const entry = registry.get(slug);
  if (!entry || entry.status === "stopped" || !entry.child) return; // reste en inbox, redelivre au restart
  if (entry.status === "working") {
    entry.pendingInbound.push(envelope);
    return;
  }
  injectInbound(entry, slug, envelope);
}

function injectInbound(entry, slug, envelope) {
  entry.status = "working";
  entry.child.send({ type: "bus-in", envelope });
  // Ack TRANSPORT a l'injection (pas au traitement) : le curseur avance des
  // que le message est entre dans la session. Une panne pendant le traitement
  // ne rejoue pas le message, mais la session en garde la trace.
  bus.ack(slug, envelope.id);
  write({
    event: "bus.injected",
    params: { agent: slug, id: envelope.id, from: envelope.from },
  });
  write({ event: "agent.status", params: agentStatus(slug) });
}

function flushPending(slug) {
  const entry = registry.get(slug);
  if (!entry || entry.status === "stopped") return;
  const next = entry.pendingInbound.shift();
  if (next) injectInbound(entry, slug, next);
}

// ---------- workspace ----------

function ensureWorkspace() {
  fs.mkdirSync(path.join(WORKSPACE, "orders"), { recursive: true });
  const wsFile = path.join(WORKSPACE, "workspace.json");
  if (!fs.existsSync(wsFile)) {
    fs.writeFileSync(
      wsFile,
      JSON.stringify({ name: "AgentDesk", version: 0, created: new Date().toISOString() }, null, 2) + "\n"
    );
  }
  ensureAgent("main", {
    name: "Main",
    description: "Agent principal du POC Roster : assistant generaliste de l'espace de travail.",
    allowed_tools: ["Read", "Glob", "Grep"],
    claudeMd: [
      "# Agent Main - Roster POC",
      "",
      "Tu es Main, l'agent principal de l'espace de travail Roster de Matteo.",
      "Tu reponds en francais, de facon concise et directe.",
      "Tu es un POC : ton perimetre est la conversation et la lecture de",
      "fichiers dans ton dossier de travail. Pas d'ecriture, pas de shell.",
      "Style sobre : pas d'emoji, pas de tiret long.",
      "",
    ].join("\n"),
  });
}

function ensureAgent(slug, { name, description, allowed_tools, claudeMd }) {
  const dir = path.join(WORKSPACE, "agents", slug);
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  fs.mkdirSync(path.join(dir, "memory"), { recursive: true });
  fs.mkdirSync(path.join(dir, "bus"), { recursive: true });
  for (const f of ["bus/inbox.jsonl", "bus/outbox.jsonl"]) {
    const p = path.join(dir, f);
    if (!fs.existsSync(p)) fs.writeFileSync(p, "");
  }
  const agentFile = path.join(dir, "agent.json");
  if (!fs.existsSync(agentFile)) {
    fs.writeFileSync(
      agentFile,
      JSON.stringify(
        { slug, name, description, allowed_tools, last_session_id: null, created: new Date().toISOString() },
        null,
        2
      ) + "\n"
    );
  }
  const claudeMdFile = path.join(dir, "CLAUDE.md");
  if (!fs.existsSync(claudeMdFile)) fs.writeFileSync(claudeMdFile, claudeMd);
  return dir;
}

function readAgentJson(slug) {
  const p = path.join(WORKSPACE, "agents", slug, "agent.json");
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function writeAgentJson(slug, data) {
  const p = path.join(WORKSPACE, "agents", slug, "agent.json");
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
}

// ---------- agents ----------

function agentStatus(slug) {
  const entry = registry.get(slug);
  const meta = readAgentJson(slug);
  return {
    slug,
    status: entry?.status ?? "stopped",
    pid: entry?.child?.pid ?? null,
    session_id: entry?.sessionId ?? meta.last_session_id,
    started_at: entry?.startedAt ?? null,
  };
}

function startAgent(slug) {
  const existing = registry.get(slug);
  if (existing && existing.status !== "stopped") {
    return agentStatus(slug);
  }
  const agentDir = path.join(WORKSPACE, "agents", slug);
  if (!fs.existsSync(agentDir)) throw new Error(`agent inconnu: ${slug}`);
  const meta = readAgentJson(slug);

  const child = fork(CHILD_PATH, [], { stdio: ["ignore", "pipe", "pipe", "ipc"] });
  const entry = {
    child,
    status: "starting",
    sessionId: null,
    startedAt: new Date().toISOString(),
    pendingInbound: [],
  };
  registry.set(slug, entry);

  child.stdout.on("data", () => {}); // le SDK ne doit rien ecrire ici, on draine
  child.stderr.on("data", (d) =>
    write({ event: "agent.log", params: { agent: slug, stream: "stderr", data: String(d) } })
  );

  child.on("message", (msg) => {
    if (msg.type === "ready") {
      entry.status = "idle";
      write({ event: "agent.status", params: agentStatus(slug) });
    } else if (msg.type === "session") {
      entry.sessionId = msg.sessionId;
      const meta2 = readAgentJson(slug);
      meta2.last_session_id = msg.sessionId;
      writeAgentJson(slug, meta2);
      write({ event: "agent.status", params: agentStatus(slug) });
    } else if (msg.type === "stream") {
      write({ event: "chat.stream", params: { agent: slug, payload: msg.payload } });
    } else if (msg.type === "idle") {
      entry.status = "idle";
      write({ event: "agent.status", params: agentStatus(slug) });
      // fin de tour : on injecte l'enveloppe suivante mise en file
      flushPending(slug);
    } else if (msg.type === "bus-out") {
      // ANTI-USURPATION (vecteur C1) : `from` est impose ici a partir du
      // canal IPC emetteur. La valeur eventuellement fournie par l'agent
      // n'est jamais lue.
      try {
        const envelope = makeEnvelope({
          from: slug,
          to: msg.to,
          type: msg.msgType,
          payload: msg.payload ?? {},
          replyTo: msg.replyTo ?? null,
        });
        const id = bus.publish(envelope);
        child.send({ type: "bus-result", callId: msg.callId, ok: true, id });
        write({
          event: "bus.published",
          params: { agent: slug, id, to: msg.to, type: msg.msgType },
        });
      } catch (e) {
        child.send({
          type: "bus-result",
          callId: msg.callId,
          ok: false,
          error: String(e?.message || e),
        });
      }
    } else if (msg.type === "stderr") {
      write({ event: "agent.log", params: { agent: slug, stream: "sdk-stderr", data: msg.data } });
    } else if (msg.type === "error") {
      entry.status = "error";
      write({ event: "agent.error", params: { agent: slug, message: msg.message } });
    }
  });

  child.on("exit", (code) => {
    entry.status = "stopped";
    write({ event: "agent.exit", params: { agent: slug, code } });
    // l'UI suit le statut via agent.status : refleter le crash/arret aussi la
    write({ event: "agent.status", params: agentStatus(slug) });
  });

  const peers = fs
    .readdirSync(path.join(WORKSPACE, "agents"))
    .filter((s) => s !== slug);
  child.send({
    type: "start",
    slug,
    agentDir,
    workspaceDir: WORKSPACE,
    peers,
    resumeSessionId: meta.last_session_id || undefined,
  });
  // Un agent qui demarre est automatiquement abonne a son inbox : les
  // messages recus pendant qu'il etait down sont redelivres (reveil).
  bus.subscribe(slug);
  return agentStatus(slug);
}

function stopAgent(slug) {
  const entry = registry.get(slug);
  if (entry?.child && entry.status !== "stopped") {
    entry.child.kill("SIGTERM");
    // SIGKILL apres 5s si le process resiste (discipline kill gradee).
    const pid = entry.child.pid;
    setTimeout(() => {
      try {
        process.kill(pid, 0); // encore vivant ?
        process.kill(pid, "SIGKILL");
      } catch {
        /* deja mort */
      }
    }, 5000).unref();
  }
  return agentStatus(slug);
}

function chatSend(slug, text) {
  const entry = registry.get(slug);
  if (!entry || entry.status === "stopped") throw new Error(`agent non demarre: ${slug}`);
  entry.status = "working";
  entry.child.send({ type: "send", text });
  write({ event: "agent.status", params: agentStatus(slug) });
  return { queued: true };
}

// ---------- boucle stdio ----------

const METHODS = {
  "agent.create": ({ slug, name, description, allowed_tools, claude_md }) => {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug ?? ""))
      throw new Error(`slug invalide: ${slug}`);
    ensureAgent(slug, {
      name: name ?? slug,
      description: description ?? "",
      allowed_tools: allowed_tools ?? ["Read", "Glob", "Grep"],
      claudeMd:
        claude_md ??
        `# Agent ${name ?? slug} - Roster POC\n\nTu reponds en francais, de facon concise. Style sobre : pas d'emoji, pas de tiret long.\n`,
    });
    return agentStatus(slug);
  },
  "agent.start": ({ agent }) => startAgent(agent),
  "agent.stop": ({ agent }) => stopAgent(agent),
  "agent.status": ({ agent }) => agentStatus(agent),
  "agent.list": () => {
    const dir = path.join(WORKSPACE, "agents");
    return fs.readdirSync(dir).map((slug) => agentStatus(slug));
  },
  "chat.send": ({ agent, text }) => chatSend(agent, text),
  "bus.publish": ({ envelope }) => {
    const full = makeEnvelope({
      from: envelope.from,
      to: envelope.to,
      type: envelope.type,
      payload: envelope.payload,
      replyTo: envelope.reply_to ?? null,
      id: envelope.id,
      ts: envelope.ts,
    });
    return { id: bus.publish(full) };
  },
  "bus.subscribe": ({ agent }) => bus.subscribe(agent),
  "bus.unsubscribe": ({ agent }) => bus.unsubscribe(agent),
  "bus.ack": ({ agent, id }) => bus.ack(agent, id),
};

ensureWorkspace();
write({ event: "supervisor.ready", params: { workspace: WORKSPACE, pid: process.pid } });

readJsonLines(
  process.stdin,
  (msg) => {
    const { id, method, params } = msg;
    const fn = METHODS[method];
    if (!fn) {
      write({ id, ok: false, error: { message: `methode inconnue: ${method}` } });
      return;
    }
    try {
      write({ id, ok: true, result: fn(params ?? {}) });
    } catch (e) {
      write({ id, ok: false, error: { message: String(e?.message || e) } });
    }
  },
  (err) => write({ event: "supervisor.log", params: { level: "warn", message: err.message } })
);

process.stdin.on("end", () => {
  for (const slug of registry.keys()) stopAgent(slug);
  process.exit(0);
});
