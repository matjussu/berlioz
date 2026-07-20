// Process enfant : tient UNE session Claude Agent SDK persistante pour UN agent,
// et cable cette session au bus du supervisor dans les deux sens.
// Lance par le supervisor via child_process.fork (IPC Node).
//
// Messages recus (process.on("message")) :
//   {type:"start", agentDir, workspaceDir, resumeSessionId?, peers?}
//   {type:"send", text}
//   {type:"bus-in", envelope}       <- injection inbound (bus -> session)
//   {type:"bus-result", callId, ok, error?, id?}
// Messages emis (process.send) :
//   {type:"ready"} | {type:"session", sessionId} | {type:"stream", payload}
//   {type:"idle"} | {type:"error", message} | {type:"stderr", data}
//   {type:"bus-out", callId, to, msgType, payload, replyTo}  <- outbound
//
// SECURITE : l'enfant n'envoie JAMAIS de champ `from`. L'identite de
// l'emetteur est decidee par le supervisor a partir du canal IPC qui porte
// le message (voir supervisor.mjs, vecteur C1 anti-usurpation).

import { query, createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";

let sessionId = null;
let mySlug = null;
const queue = [];
let wake = null;

// Appels bus en vol : callId -> {resolve, reject}
let nextCallId = 1;
const busCalls = new Map();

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

function enqueueUserText(text) {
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

// Injection inbound : l'enveloppe arrive comme un tour utilisateur, avec
// l'enveloppe brute pour que l'agent puisse repondre (reply_to) sans deviner.
function injectEnvelope(envelope) {
  enqueueUserText(
    [
      `[BUS] message recu de "${envelope.from}" (type: ${envelope.type}).`,
      `Enveloppe: ${JSON.stringify(envelope)}`,
      "",
      "Traite ce message. Pour repondre, utilise l'outil bus_publish avec",
      `to="${envelope.from}" et reply_to="${envelope.id}".`,
    ].join("\n")
  );
}

// Outbound : le tool passe la demande au supervisor et attend son verdict.
// Aucun champ `from` n'est expose a l'agent : il ne peut pas se declarer
// emetteur d'un autre agent.
const busServer = createSdkMcpServer({
  name: "roster-bus",
  version: "0.1.0",
  tools: [
    tool(
      "bus_publish",
      "Publie un message sur le bus de coordination Roster vers un autre agent. L'expediteur est determine automatiquement par le systeme.",
      {
        to: z.string().describe("slug de l'agent destinataire"),
        type: z
          .enum([
            "order",
            "order-ack",
            "order-blocked",
            "order-unblock",
            "order-done",
            "ping",
            "pong",
            "resume",
            "info",
          ])
          .describe("type de message CONTRACT"),
        payload: z
          .record(z.string(), z.unknown())
          .describe("payload conforme au type (ex {text} pour info)"),
        reply_to: z
          .string()
          .nullable()
          .optional()
          .describe("id du message auquel on repond, sinon null"),
      },
      async (args) => {
        const callId = nextCallId++;
        const result = await new Promise((resolve) => {
          busCalls.set(callId, resolve);
          process.send?.({
            type: "bus-out",
            callId,
            to: args.to,
            msgType: args.type,
            payload: args.payload ?? {},
            replyTo: args.reply_to ?? null,
          });
        });
        return {
          content: [
            {
              type: "text",
              text: result.ok
                ? `Message publie (id ${result.id}).`
                : `Echec publication: ${result.error}`,
            },
          ],
          isError: !result.ok,
        };
      }
    ),
  ],
});

// Auth = session Claude Code locale de l'utilisateur (abonnement).
// On retire toute variable ANTHROPIC_* pour interdire un fallback cle API.
function buildEnv() {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  delete env.ANTHROPIC_BASE_URL;
  return env;
}

async function runSession({ agentDir, resumeSessionId, peers = [] }) {
  const peerLine = peers.length
    ? `Agents joignables sur le bus : ${peers.join(", ")}.`
    : "Aucun autre agent sur le bus pour l'instant.";
  const stream = query({
    prompt: messageGenerator(),
    options: {
      cwd: agentDir,
      // Preset claude_code + settingSources project => le CLAUDE.md du dossier
      // de l'agent est charge comme memoire projet.
      systemPrompt: {
        type: "preset",
        preset: "claude_code",
        append: [
          `Tu es l'agent "${mySlug}" dans Roster.`,
          peerLine,
          "Tu peux ecrire aux autres agents avec l'outil bus_publish.",
          "Ton identite d'expediteur est imposee par le systeme : tu ne la choisis pas.",
        ].join("\n"),
      },
      settingSources: ["project"],
      // Permissions reelles = outils reellement accordes (pas de flags decoratifs).
      permissionMode: "bypassPermissions",
      allowedTools: ["Read", "Glob", "Grep", "mcp__roster-bus__bus_publish"],
      mcpServers: { "roster-bus": busServer },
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
    mySlug = msg.slug ?? null;
    runSession(msg).catch((e) => {
      process.send?.({ type: "error", message: String(e?.stack || e) });
      process.exit(1);
    });
    process.send?.({ type: "ready" });
  } else if (msg.type === "send") {
    enqueueUserText(msg.text);
  } else if (msg.type === "bus-in") {
    injectEnvelope(msg.envelope);
  } else if (msg.type === "bus-result") {
    const resolve = busCalls.get(msg.callId);
    if (resolve) {
      busCalls.delete(msg.callId);
      resolve({ ok: msg.ok, id: msg.id, error: msg.error });
    }
  }
});
