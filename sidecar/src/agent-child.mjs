// Process enfant : tient UNE session Claude Agent SDK persistante pour UN agent.
// Lance par le supervisor via child_process.fork (IPC Node).
//
// Messages recus (process.on("message")) :
//   {type:"start", agentDir, workspaceDir, resumeSessionId?}
//   {type:"send", text}
// Messages emis (process.send) :
//   {type:"ready"} | {type:"session", sessionId} | {type:"stream", payload}
//   {type:"idle"} | {type:"error", message} | {type:"stderr", data}

import { query } from "@anthropic-ai/claude-agent-sdk";

let sessionId = null;
const queue = [];
let wake = null;

async function* messageGenerator() {
  while (true) {
    if (queue.length === 0) {
      await new Promise((resolve) => {
        wake = resolve;
      });
    }
    while (queue.length > 0) {
      yield queue.shift();
    }
  }
}

function pushUserText(text) {
  queue.push({
    type: "user",
    message: { role: "user", content: [{ type: "text", text }] },
    parent_tool_use_id: null,
    session_id: sessionId ?? "",
  });
  if (wake) {
    const resolve = wake;
    wake = null;
    resolve();
  }
}

// Auth = session Claude Code locale de l'utilisateur (abonnement).
// On retire toute variable ANTHROPIC_* pour interdire un fallback cle API.
function buildEnv() {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  delete env.ANTHROPIC_BASE_URL;
  return env;
}

async function runSession({ agentDir, resumeSessionId }) {
  const stream = query({
    prompt: messageGenerator(),
    options: {
      cwd: agentDir,
      // Preset claude_code + settingSources project => le CLAUDE.md du dossier
      // de l'agent est charge comme memoire projet.
      systemPrompt: { type: "preset", preset: "claude_code" },
      settingSources: ["project"],
      // Permissions reelles = outils reellement accordes (pas de flags decoratifs).
      permissionMode: "bypassPermissions",
      allowedTools: ["Read", "Glob", "Grep"],
      includePartialMessages: true,
      env: buildEnv(),
      stderr: (data) => process.send?.({ type: "stderr", data: String(data) }),
      ...(resumeSessionId ? { resume: resumeSessionId } : {}),
    },
  });

  for await (const msg of stream) {
    if (msg.type === "system" && msg.subtype === "init" && msg.session_id) {
      sessionId = msg.session_id;
      process.send?.({ type: "session", sessionId });
    }
    process.send?.({ type: "stream", payload: msg });
    if (msg.type === "result") {
      process.send?.({ type: "idle" });
    }
  }
}

process.on("message", (msg) => {
  if (msg.type === "start") {
    runSession(msg).catch((e) => {
      process.send?.({ type: "error", message: String(e?.stack || e) });
      process.exit(1);
    });
    process.send?.({ type: "ready" });
  } else if (msg.type === "send") {
    pushUserText(msg.text);
  }
});
