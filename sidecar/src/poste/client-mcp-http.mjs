// POSTE DE TRAVAIL - client MCP Streamable HTTP FAIT MAIN (Lot 3, 07/09/2026).
//
// Le superviseur devient CLIENT du Playwright MCP (mode --extension, transport
// HTTP) SANS dependance : @modelcontextprotocol/sdk est le repli NOMME, non
// utilise (decision Matteo D2, 07/09). Zero dep cliente : le transport est petit
// et falsifiable a sec sur une fixture reelle.
//
// TRANSPORT EPINGLE PAR LA MESURE (regle 13). Mesure du 07/09, @playwright/mcp
// 0.0.80, serveur Playwright 1.63.0-alpha-2026-08-31 :
//   - endpoint : POST <base>/mcp
//   - en-tetes : `Accept: application/json, text/event-stream`,
//                `Content-Type: application/json`
//   - REPONSE : content-type `text/event-stream`, UN evenement par requete, cadre
//     exact  "event: message\n" puis "data: {json-rpc}\n" puis ligne vide (LF).
//     Le corps `data:` est le message JSON-RPC 2.0 complet (result/error, id).
//   - SESSION : `initialize` rend un en-tete `Mcp-Session-Id` (uuid) a RE-EMETTRE
//     sur chaque requete suivante ; `notifications/initialized` -> statut 202.
//   - protocolVersion negociee : 2025-06-18.
//   Fixtures reelles capturees ce jour (sidecar/test/fixtures/mcp-sse-2026-09-07/):
//   initialize.body, tools-list.body, tabs-noext.body. test-poste-nav rejoue
//   `messagesDeSse` dessus : le jour ou @playwright/mcp change de cadre, ca
//   ROUGIT ICI (test a sec) et pas en prod (condition D2b).
//
// A la difference du pont stdio (pont-windows.mjs), HTTP est requete/reponse : le
// corps de CHAQUE POST porte la reponse a CET id. Pas de table de waiters : on lit
// la reponse dans le corps du POST. Le timeout borne chaque appel (jamais un hang).

export const PROTOCOLE_MCP = "2025-06-18";

/**
 * Parseur SSE PUR et falsifiable a sec. Un flux `text/event-stream` = des
 * evenements separes par une ligne vide ; chaque evenement porte des lignes
 * `champ: valeur`. On ne retient que les `data:` (concatenees par `\n` si
 * plusieurs, per spec SSE), et on JSON.parse chaque evenement. Rend la LISTE des
 * messages JSON-RPC extraits.
 * @param {string} texte
 * @returns {any[]}
 */
export function messagesDeSse(texte) {
  const messages = [];
  for (const bloc of String(texte ?? "").split(/\r?\n\r?\n/)) {
    const datas = [];
    for (const ligne of bloc.split(/\r?\n/)) {
      const m = /^data:\s?(.*)$/.exec(ligne);
      if (m) datas.push(m[1]);
    }
    if (!datas.length) continue;
    try { messages.push(JSON.parse(datas.join("\n"))); } catch { /* data non-JSON : ignoree */ }
  }
  return messages;
}

/** Lit le corps d'une reponse (SSE ou JSON) en une liste de messages JSON-RPC. */
async function lireMessages(res) {
  const ct = (res.headers?.get?.("content-type") || "").toLowerCase();
  const texte = await res.text();
  if (ct.includes("text/event-stream")) return messagesDeSse(texte);
  // repli : corps JSON direct (un seul message)
  try { return [JSON.parse(texte)]; } catch { return []; }
}

/**
 * Client MCP HTTP. `fetchImpl` est injectable (tests a sec sur fixture).
 * @param {object} opt
 * @param {string} opt.baseUrl   ex "http://localhost:9333" (Host localhost impose
 *                               par le check DNS-rebinding, mesure 07/09)
 * @param {typeof fetch} [opt.fetchImpl]
 * @param {number} [opt.timeoutMs]
 * @param {string} [opt.nom]
 */
export function creerClientMcpHttp({ baseUrl, fetchImpl, timeoutMs = 30000, nom = "berlioz-poste" } = {}) {
  const f = fetchImpl ?? globalThis.fetch;
  const urlMcp = String(baseUrl).replace(/\/+$/, "") + "/mcp";
  let sessionId = null;
  let nextId = 0;

  async function poster(corps) {
    const headers = {
      "Content-Type": "application/json",
      "Accept": "application/json, text/event-stream",
    };
    if (sessionId) headers["Mcp-Session-Id"] = sessionId;
    const res = await f(urlMcp, {
      method: "POST",
      headers,
      body: JSON.stringify(corps),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const sid = res.headers?.get?.("mcp-session-id");
    if (sid) sessionId = sid;
    return res;
  }

  /** Requete JSON-RPC avec id : rend {ok, result} ou {ok:false, raison}. */
  async function rpc(method, params) {
    const id = ++nextId;
    let res;
    try {
      res = await poster({ jsonrpc: "2.0", id, method, params: params ?? {} });
    } catch (e) {
      return { ok: false, raison: `MCP HTTP injoignable (${String(e?.message ?? e).slice(0, 140)})` };
    }
    if (!res.ok && res.status >= 400) {
      const t = await res.text().catch(() => "");
      return { ok: false, raison: `MCP HTTP ${res.status} ${t.slice(0, 120)}`.trim() };
    }
    const messages = await lireMessages(res);
    const msg = messages.find((m) => m && m.id === id) ?? messages[0];
    if (!msg) return { ok: false, raison: "MCP : reponse vide (aucun message JSON-RPC)" };
    if (msg.error) return { ok: false, raison: `MCP erreur ${msg.error.code ?? ""} ${msg.error.message ?? ""}`.trim() };
    return { ok: true, result: msg.result };
  }

  /** Notification (sans id) : pas de reponse attendue (202). */
  async function notifier(method, params) {
    try { await poster({ jsonrpc: "2.0", method, params: params ?? {} }); } catch { /* best-effort */ }
  }

  return {
    /** Handshake MCP. Rend {ok, serverInfo} ou {ok:false, raison}. */
    async initialiser() {
      const init = await rpc("initialize", {
        protocolVersion: PROTOCOLE_MCP,
        capabilities: {},
        clientInfo: { name: nom, version: "0.1.0" },
      });
      if (!init.ok) return init;
      await notifier("notifications/initialized");
      return { ok: true, serverInfo: init.result?.serverInfo };
    },

    /**
     * Appelle un outil MCP. Rend {ok, contenu, isError} ou {ok:false, raison}.
     * Un OUTIL en erreur (result.isError) est un ok:false PORTE PAR result : on le
     * remonte avec le texte, jamais un vide muet (support G6).
     */
    async appelOutil(name, args) {
      const r = await rpc("tools/call", { name, arguments: args ?? {} });
      if (!r.ok) return r;
      const res = r.result ?? {};
      const contenu = Array.isArray(res.content) ? res.content : [];
      const texte = contenu.filter((c) => c?.type === "text").map((c) => c.text).join("\n");
      const image = contenu.find((c) => c?.type === "image");
      if (res.isError) {
        return { ok: false, raison: texte || "outil MCP en erreur (sans texte)", isError: true };
      }
      return { ok: true, texte, image, contenu };
    },

    sessionId: () => sessionId,
  };
}
