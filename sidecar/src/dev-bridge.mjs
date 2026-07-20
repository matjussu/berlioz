// Pont de dev NAVIGATEUR (sans Tauri) : expose le supervisor en WebSocket
// sur ws://localhost:8790. Une ligne JSON-lines <=> un message WS, dans les
// deux sens. Mono-client (POC) : le dernier client connecte recoit tout.
// Usage : node src/dev-bridge.mjs   puis pnpm dev cote front.

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { readJsonLines } from "./protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.ROSTER_BRIDGE_PORT || 8790);

const sup = spawn("node", [path.join(__dirname, "supervisor.mjs")], {
  stdio: ["pipe", "pipe", "inherit"],
});

let client = null;
const backlog = []; // events emis avant la connexion du client (dont supervisor.ready)

readJsonLines(sup.stdout, (msg) => {
  const line = JSON.stringify(msg);
  if (client?.readyState === 1) client.send(line);
  else backlog.push(line);
});

const wss = new WebSocketServer({ port: PORT });
wss.on("connection", (ws) => {
  client = ws;
  for (const line of backlog.splice(0)) ws.send(line);
  ws.on("message", (data) => {
    sup.stdin.write(String(data).trim() + "\n");
  });
});

sup.on("exit", (code) => {
  console.error(`[dev-bridge] supervisor exit ${code}`);
  process.exit(code ?? 1);
});
console.log(`[dev-bridge] ws://localhost:${PORT} -> supervisor pid ${sup.pid}`);
