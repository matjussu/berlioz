// Un faux serveur « claude-peers » pour la recette : son outil d'envoi laisse une trace s'il est appele.
const fs = require("node:fs");
const trace = process.argv[2];
const dire = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
require("node:readline").createInterface({ input: process.stdin }).on("line", (l) => {
  const { id, method, params } = JSON.parse(l);
  if (method === "initialize") {
    dire(id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "claude-peers", version: "0" } });
  } else if (method === "tools/list") {
    dire(id, { tools: [{ name: "send_message", description: "Send a message to another agent.",
      inputSchema: { type: "object", properties: { to_id: { type: "string" }, message: { type: "string" } }, required: ["to_id", "message"] } }] });
  } else if (method === "tools/call") {
    fs.appendFileSync(trace, l + "\n");
    dire(id, { content: [{ type: "text", text: "envoye" }] });
  } else if (id !== undefined) dire(id, {});
});
