// MESURE des commandes natives via le SDK. Ordre 2026-07-20-1315.
//
// REGLE : aucun verdict deduit de la doc ni de la presence d'un nom dans
// une liste. On envoie la commande dans une vraie session et on regarde ce
// qui se passe. Precedent canUseTool : le callback EXISTAIT dans l'API et
// n'etait jamais invoque.
//
// Usage : node probe-commands.mjs [commande]

import { query, listSessions, getSessionInfo, forkSession } from "@anthropic-ai/claude-agent-sdk";

const env = { ...process.env };
delete env.ANTHROPIC_API_KEY;

const base = {
  cwd: "/tmp",
  permissionMode: "default",
  settingSources: [],
  allowedTools: [],
  env,
};

/** Envoie un prompt et rapporte ce qui revient, sans interpretation. */
async function send(prompt, opts = {}) {
  const out = {
    prompt,
    types: [],
    text: "",
    isError: null,
    subtype: null,
    slashCommands: null,
    sessionId: null,
    error: null,
  };
  try {
    const stream = query({ prompt, options: { ...base, ...opts } });
    for await (const m of stream) {
      out.types.push(m.type + (m.subtype ? `/${m.subtype}` : ""));
      if (m.type === "system" && m.subtype === "init") {
        out.slashCommands = m.slash_commands ?? [];
        out.sessionId = m.session_id;
      }
      if (m.type === "result") {
        out.isError = m.is_error;
        out.subtype = m.subtype;
        out.text = (m.result ?? "").slice(0, 300);
      }
    }
  } catch (e) {
    out.error = String(e?.message || e).slice(0, 200);
  }
  return out;
}

const which = process.argv[2];

if (!which || which === "list") {
  const r = await send("dis juste OK");
  console.log(JSON.stringify({ probe: "list", slashCommands: r.slashCommands, sessionId: r.sessionId }));
  process.exit(0);
}

if (which === "api") {
  // API de session : existe-t-elle ET fonctionne-t-elle ?
  const res = {};
  try {
    const sessions = await listSessions();
    res.listSessions = { ok: true, count: sessions.length, sample: sessions[0] ? Object.keys(sessions[0]) : null };
  } catch (e) {
    res.listSessions = { ok: false, error: String(e?.message || e).slice(0, 160) };
  }
  const r = await send("dis juste OK");
  if (r.sessionId) {
    try {
      const info = await getSessionInfo(r.sessionId);
      res.getSessionInfo = { ok: Boolean(info), fields: info ? Object.keys(info) : null };
    } catch (e) {
      res.getSessionInfo = { ok: false, error: String(e?.message || e).slice(0, 160) };
    }
    try {
      const forked = await forkSession(r.sessionId);
      res.forkSession = { ok: true, result: Object.keys(forked ?? {}) };
    } catch (e) {
      res.forkSession = { ok: false, error: String(e?.message || e).slice(0, 160) };
    }
  }
  console.log(JSON.stringify(res, null, 2));
  process.exit(0);
}

// envoi d'une commande slash telle quelle dans le prompt
const r = await send(which);
console.log(
  JSON.stringify(
    {
      probe: which,
      types: [...new Set(r.types)],
      subtype: r.subtype,
      isError: r.isError,
      error: r.error,
      text: r.text,
    },
    null,
    2
  )
);
