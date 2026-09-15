// ENFANT DE RECETTE (sidecar/recette-moteur-node.mjs) : se comporte comme un
// agent qui declare qmd en STDIO, a la maniere de l'agent jarvis
// (`/home/matteo_linux/.bun/bin/qmd mcp`). Aucune session SDK : il lance qmd
// avec SON environnement (celui que le superviseur lui transmet, PATH compris),
// lui envoie un MCP initialize, et journalise ce qu'il a obtenu. Il journalise
// aussi les URL de demons partages recues, et le node qui le fait tourner.
import { spawn } from "node:child_process";
import fs from "node:fs";

const LOG = process.env.ROSTER_SPY_LOG;
const QMD = process.env.RECETTE_QMD_STDIO_BIN || "/home/matteo_linux/.bun/bin/qmd";
const noter = (o) => {
  if (LOG) fs.appendFileSync(LOG, JSON.stringify(o) + "\n");
};

process.on("message", (msg) => {
  if (msg.type !== "start") return;
  process.send?.({ type: "ready" });
  process.send?.({ type: "session", sessionId: "recette-qmd-stdio" });
  noter({
    agentNode: process.execPath,
    agentVersion: process.version,
    urls: Object.fromEntries(
      Object.entries(process.env).filter(([k]) => /^ROSTER_(QMD|VAULT)_HTTP_URL$/.test(k)),
    ),
  });
  const d = spawn(QMD, ["mcp"], { stdio: ["pipe", "pipe", "pipe"], env: process.env });
  let sortie = "";
  let erreurs = "";
  let fini = false;
  const finir = (r) => {
    if (fini) return;
    fini = true;
    noter({ qmdStdio: r });
    try {
      d.kill("SIGTERM");
    } catch {
      /* deja parti */
    }
  };
  const borne = setTimeout(() => finir({ ok: false, raison: "pas de reponse en 30 s", stderr: erreurs.slice(0, 300) }), 30_000);
  d.stdout.on("data", (b) => {
    sortie += b;
    const ligne = sortie.split("\n").find((l) => l.includes('"id":1'));
    if (!ligne) return;
    clearTimeout(borne);
    let exe = null;
    try {
      exe = fs.readlinkSync(`/proc/${d.pid}/exe`);
    } catch {
      /* processus deja termine */
    }
    finir({ ok: /"result"/.test(ligne), qmdExe: exe, reponse: ligne.slice(0, 160) });
  });
  d.stderr.on("data", (b) => (erreurs += b));
  d.on("exit", (code) => {
    if (fini) return;
    clearTimeout(borne);
    finir({ ok: false, code, stderr: erreurs.slice(0, 300) });
  });
  d.stdin.write(
    JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "recette", version: "0" } },
    }) + "\n",
  );
});
