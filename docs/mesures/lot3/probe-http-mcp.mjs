// SONDE JETABLE (lot 3, phase 0) - un client Streamable-HTTP fait main tient-il ?
// POST /mcp initialize -> Mcp-Session-Id ? content-type JSON ou SSE ? puis
// notifications/initialized (202 ?) puis tools/list avec la session. Mesure la
// COMPLEXITE reelle du client HTTP (vs @modelcontextprotocol/sdk).
import { spawn, execSync } from "node:child_process";

const PORT = 9766;
const HOST = "localhost"; // le check d'hote exige localhost:PORT (mesure precedente)
const BASE = `http://${HOST}:${PORT}/mcp`;

const child = spawn("setsid", ["npx", "-y", "@playwright/mcp@latest", "--extension", "--port", String(PORT), "--host", "0.0.0.0"], { stdio: ["ignore", "ignore", "ignore"], detached: true });
await new Promise((r) => setTimeout(r, 8000));

const H = { "Content-Type": "application/json", "Accept": "application/json, text/event-stream" };
function body(o) { return JSON.stringify(o); }
// lit une reponse Streamable HTTP : soit JSON, soit SSE (lignes data:)
async function lire(res) {
  const ct = res.headers.get("content-type") || "";
  const txt = await res.text();
  if (ct.includes("text/event-stream")) {
    const datas = txt.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim());
    return { ct, parsed: datas.map((d) => { try { return JSON.parse(d); } catch { return d; } }) };
  }
  try { return { ct, parsed: JSON.parse(txt) }; } catch { return { ct, parsed: txt.slice(0, 200) }; }
}

try {
  const t0 = Date.now();
  const r1 = await fetch(BASE, { method: "POST", headers: H, body: body({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "probe-http", version: "0" } } }) });
  const sid = r1.headers.get("mcp-session-id");
  const initR = await lire(r1);
  console.log("initialize: status", r1.status, "| content-type:", initR.ct, "| Mcp-Session-Id:", sid, "|", Date.now() - t0, "ms");
  console.log("  result serverInfo:", JSON.stringify((Array.isArray(initR.parsed) ? initR.parsed[0] : initR.parsed)?.result?.serverInfo));

  const H2 = { ...H };
  if (sid) H2["Mcp-Session-Id"] = sid;
  const r2 = await fetch(BASE, { method: "POST", headers: H2, body: body({ jsonrpc: "2.0", method: "notifications/initialized" }) });
  console.log("notifications/initialized: status", r2.status, "(202 attendu)");

  const t1 = Date.now();
  const r3 = await fetch(BASE, { method: "POST", headers: H2, body: body({ jsonrpc: "2.0", id: 2, method: "tools/list" }) });
  const tlR = await lire(r3);
  const msg = Array.isArray(tlR.parsed) ? tlR.parsed.find((m) => m?.id === 2) : tlR.parsed;
  console.log("tools/list: status", r3.status, "| content-type:", tlR.ct, "| nb outils:", msg?.result?.tools?.length, "|", Date.now() - t1, "ms");
  console.log("\nVERDICT client HTTP fait main : POST + lecture", tlR.ct.includes("event-stream") ? "SSE (data:)" : "JSON direct", sid ? "+ header session" : "sans session");
} catch (e) {
  console.error("SONDE HTTP ECHEC:", e.message);
} finally {
  try { process.kill(-child.pid, "SIGTERM"); } catch {}
  setTimeout(() => { try { process.kill(-child.pid, "SIGKILL"); } catch {}; process.exit(0); }, 800);
}
