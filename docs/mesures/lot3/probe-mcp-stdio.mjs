// SONDE JETABLE (lot 3, phase 0) - prouve qu'un client MCP stdio hand-rolled
// (JSON delimite par newline, meme cadre que pont.py) parle a Playwright MCP,
// SANS @modelcontextprotocol/sdk et SANS navigateur (mode --extension = pas de
// lancement de browser). Mesure : cadre newline-JSON ? latence initialize +
// tools/list ? noms exacts des outils browser_* pour le mapping poste_nav_*.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const t0 = Date.now();
const child = spawn("npx", ["-y", "@playwright/mcp@latest", "--extension"], {
  stdio: ["pipe", "pipe", "pipe"],
});
const waiters = new Map();
let framesLignes = 0;
let firstMs = null;

const rl = createInterface({ input: child.stdout });
rl.on("line", (raw) => {
  const s = String(raw).replace(/\r$/, "").trim();
  if (!s) return;
  framesLignes++;
  if (firstMs === null) firstMs = Date.now() - t0;
  let o;
  try { o = JSON.parse(s); } catch { console.log("NON-JSON stdout:", s.slice(0, 120)); return; }
  if (o.id != null && waiters.has(o.id)) { waiters.get(o.id)(o); waiters.delete(o.id); }
});
child.stderr.on("data", (d) => process.stderr.write("[pw-mcp stderr] " + String(d)));

let nextId = 1;
function call(method, params) {
  const id = nextId++;
  const started = Date.now();
  return new Promise((res, rej) => {
    waiters.set(id, (o) => res({ o, ms: Date.now() - started }));
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    setTimeout(() => rej(new Error(`timeout ${method}`)), 25000);
  });
}
function notify(method, params) {
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
}

try {
  const init = await call("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "berlioz-poste-probe", version: "0.0.0" },
  });
  console.log("=== initialize ===");
  console.log("latence initialize:", init.ms, "ms ; 1re ligne stdout a", firstMs, "ms");
  console.log("protocolVersion serveur:", init.o.result?.protocolVersion);
  console.log("serverInfo:", JSON.stringify(init.o.result?.serverInfo));
  console.log("capabilities:", JSON.stringify(init.o.result?.capabilities));

  notify("notifications/initialized", {});

  const tl = await call("tools/list", {});
  const tools = tl.o.result?.tools ?? [];
  console.log("\n=== tools/list ===");
  console.log("latence tools/list:", tl.ms, "ms ; nb outils:", tools.length);
  const MAPPES = ["browser_navigate", "browser_snapshot", "browser_take_screenshot",
    "browser_click", "browser_type", "browser_press_key", "browser_tabs"];
  for (const name of MAPPES) {
    const t = tools.find((x) => x.name === name);
    if (!t) { console.log(`\n### ${name} : ABSENT`); continue; }
    console.log(`\n### ${name}`);
    console.log("desc:", (t.description ?? "").replace(/\s+/g, " ").slice(0, 400));
    console.log("schema:", JSON.stringify(t.inputSchema?.properties ?? {}));
    console.log("required:", JSON.stringify(t.inputSchema?.required ?? []));
  }
  console.log("\ncadre = newline-JSON ?", framesLignes > 0 ? "OUI (lignes JSON delimitees \\n)" : "NON");
} catch (e) {
  console.error("SONDE ECHEC:", e.message);
} finally {
  try { child.kill(); } catch {}
  setTimeout(() => process.exit(0), 300);
}
