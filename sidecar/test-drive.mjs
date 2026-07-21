// Driver de test manuel : spawn le supervisor, demarre "main", envoie un
// message, affiche le flux. Usage : node test-drive.mjs "ta question"
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const question = process.argv[2] || "Presente-toi en une phrase.";

const sup = spawn("node", [path.join(__dirname, "src/supervisor.mjs")], {
  stdio: ["pipe", "pipe", "inherit"],
});
const send = makeWriter(sup.stdin);
let nextId = 1;

const timeout = setTimeout(() => {
  console.error("TIMEOUT 120s");
  sup.kill();
  process.exit(1);
}, 120_000);

readJsonLines(sup.stdout, (msg) => {
  if (msg.event === "supervisor.ready") {
    console.log("[ready] workspace =", msg.params.workspace);
    send({ id: nextId++, method: "agent.create", params: { slug: "main", name: "Main" } });
    send({ id: nextId++, method: "agent.start", params: { agent: "main" } });
    send({ id: nextId++, method: "chat.send", params: { agent: "main", text: question } });
  } else if (msg.event === "chat.stream") {
    const p = msg.params.payload;
    if (p.type === "stream_event" && p.event?.type === "content_block_delta" && p.event.delta?.text) {
      process.stdout.write(p.event.delta.text);
    } else if (p.type === "system" && p.subtype === "init") {
      console.log("[init] session_id =", p.session_id, "| model =", p.model);
    } else if (p.type === "result") {
      console.log("\n[result]", p.subtype, "| duration_ms =", p.duration_ms, "| turns =", p.num_turns);
      clearTimeout(timeout);
      sup.stdin.end();
    }
  } else if (msg.event === "agent.error") {
    console.error("[agent.error]", msg.params.message);
    clearTimeout(timeout);
    sup.kill();
    process.exit(1);
  } else if (msg.event === "agent.log" && process.env.DEBUG) {
    console.error("[log]", msg.params.data);
  } else if (msg.id !== undefined && !msg.ok) {
    console.error("[rpc-error]", msg.error.message);
  }
});

sup.on("exit", (code) => {
  console.log("[supervisor exit]", code);
  process.exit(code ?? 0);
});
