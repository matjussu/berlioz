// Pont de dev NAVIGATEUR (sans Tauri) : expose le supervisor en WebSocket
// sur ws://localhost:8790. Une ligne JSON-lines <=> un message WS, dans les
// deux sens. Mono-client (POC) : le dernier client connecte recoit tout.
// Usage : node src/dev-bridge.mjs   puis pnpm dev cote front.

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { readJsonLines } from "./protocol.mjs";
import { sabotaged } from "./sabotage.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.ROSTER_BRIDGE_PORT || 8790);
// INTERFACE D'ECOUTE (Lot 1 migration). Defaut INCHANGE : non defini = toutes
// interfaces (comportement historique, `*:PORT`). Le chemin B voudra binder
// `127.0.0.1` pour ne pas exposer le RPC superviseur au reseau WSL - MAIS c'est
// gate (regle 13) : le spike a prouve le forwarding localhost WSL->Windows sur
// `*`, PAS sur loopback. On ne bind loopback QUE via ce flag, apres avoir mesure
// que le forwarding l'atteint (ROSTER_BRIDGE_HOST=127.0.0.1). Non defini tant
// que la mesure n'est pas verte -> aucune regression, aucun bind aveugle.
const HOST = process.env.ROSTER_BRIDGE_HOST || undefined;

// STT WSL-side (Lot 1 migration). En chemin B, le front ne spawn plus le
// superviseur : c'est CE lanceur qui pose les chemins du binaire + modele STT
// (ils vivent dans le depot, cote WSL), au lieu de l'injection front. Un env
// deja fourni reste PRIORITAIRE. L'existence est reverifiee cote superviseur
// -> un chemin absent (modele non telecharge) desactive le STT proprement.
const sttDir = path.join(__dirname, "..", "..", "src-tauri", "stt-resources");
const sup = spawn("node", [path.join(__dirname, "supervisor.mjs")], {
  stdio: ["pipe", "pipe", "inherit"],
  env: {
    ...process.env,
    BERLIOZ_STT_BIN: process.env.BERLIOZ_STT_BIN || path.join(sttDir, "berlioz-stt"),
    BERLIOZ_STT_MODEL: process.env.BERLIOZ_STT_MODEL || path.join(sttDir, "ggml-distil-fr.bin"),
  },
});

let client = null;
const backlog = []; // events emis avant la connexion du client (dont supervisor.ready)
// `supervisor.ready` est retenu pour TOUS les clients, pas seulement le
// premier. Sans cela le backlog etait a usage unique : une connexion ephemere
// (poser un decor de test) ou un simple rechargement de page consommait
// l'evenement, et la page suivante restait en "Connexion au superviseur"
// pour toujours - loadLists n'est declenche que par lui (defaut du 22/07,
// trouve par le vecteur regles-ui).
let readyLine = null;

readJsonLines(sup.stdout, (msg) => {
  const line = JSON.stringify(msg);
  if (msg.event === "supervisor.ready") readyLine = line;
  if (client?.readyState === 1) client.send(line);
  else backlog.push(line);
});

// GARDE-FOU PASSIF (Lot 3.1c). Le pont est mono-client par conception (push -> la
// DERNIERE socket). Si un client en ouvre PLUSIEURS (bug client : fuite de
// reconnexion, corrige cote agentHost transport-ws.mjs), les reponses partent vers
// la mauvaise socket EN SILENCE -> app figee (mesure 29/08, 13 min muettes). Ce
// compteur ne change RIEN au routage : il rend seulement une future fuite VISIBLE.
const clients = new Set();
const wss = new WebSocketServer(HOST ? { host: HOST, port: PORT } : { port: PORT });
wss.on("connection", (ws) => {
  clients.add(ws);
  if (clients.size > 1) {
    console.error(
      `[dev-bridge] ALERTE mono-client : ${clients.size} connexions simultanees - ` +
        `le push ne va qu'a la derniere, les autres perdent les reponses (fuite client ?)`
    );
  }
  ws.on("close", () => clients.delete(ws));
  client = ws;
  const lignes = backlog.splice(0);
  if (readyLine && !lignes.includes(readyLine) && !sabotaged("pont-sans-rejeu-ready")) {
    ws.send(readyLine); // avant le backlog : il le precede chronologiquement
  }
  for (const line of lignes) ws.send(line);
  ws.on("message", (data) => {
    sup.stdin.write(String(data).trim() + "\n");
  });
});

sup.on("exit", (code) => {
  console.error(`[dev-bridge] supervisor exit ${code}`);
  process.exit(code ?? 1);
});
console.log(
  `[dev-bridge] ws://localhost:${PORT} (bind ${HOST ?? "*"}) -> supervisor pid ${sup.pid}`
);
