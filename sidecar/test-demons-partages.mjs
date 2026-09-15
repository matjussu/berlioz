// CYCLE DE VIE DES DEMONS PARTAGES (retouches R3 du lot 4, ordre 2026-09-15-1108).
//
// Le superviseur lance au demarrage deux demons partages : qmd en HTTP, et un
// pont mcp-proxy devant un mcpvault read-only. Deux defauts mesures le 15/09 :
//   - l'URL etait donnee aux agents AU SPAWN, avant toute liaison : un port tenu
//     par un autre, ou un binaire introuvable, donnaient quand meme une URL ;
//   - la fin de stdin ne tuait pas ces demons : tous les tests laissaient des
//     orphelins sur 9800/9810.
//
// TROIS GARANTIES, UN LEVIER CHACUNE, sur des ports LIBRES (jamais 9800/9810,
// jamais ceux de la prod), avec une doublure de demon (test/demon-partage-doublure.mjs) :
//   P  port deja tenu par un ecouteur ETRANGER : aucun ready, aucune URL a l'agent ;
//   E  binaire introuvable (ENOENT) : aucun ready, aucune URL a l'agent ;
//   S  fin de stdin : 0 processus marque, 0 ecoute.
// Chaque garantie a son TEMOIN dans le meme run : un demon sain donne bien ses
// URL a l'agent (T), le port etranger est bien ouvert et les doublures vivantes
// (P0), les deux ENOENT sont bien vus (E0), les demons ecoutent avant l'arret (S0).
//
// LIMITE NOMMEE : un SIGKILL du superviseur ne passe par aucun handler. Elle
// n'est pas testee ici, parce qu'elle n'est pas corrigee.
//
// Usage : node sidecar/test-demons-partages.mjs
//   ROSTER_SABOTAGE=demons-ecoute-sans-proprietaire       -> P doit rougir
//   ROSTER_SABOTAGE=demons-ready-au-spawn                 -> E doit rougir
//   ROSTER_SABOTAGE=demons-survivent-a-la-fermeture-stdin -> S doit rougir
// Aucune session SDK : l'agent est l'enfant espion (test/spy-child.mjs).
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonLines, makeWriter } from "./src/protocol.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUP = path.join(__dirname, "src/supervisor.mjs");
const DOUBLURE = path.join(__dirname, "test/demon-partage-doublure.mjs");
const SPY = path.join(__dirname, "test/spy-child.mjs");
const ABSENT = "/nonexistent/berlioz-test-demons-partages";

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
  return ok;
};
const dodo = (ms) => new Promise((r) => setTimeout(r, ms));

async function portLibre() {
  const srv = net.createServer();
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const { port } = srv.address();
  await new Promise((r) => srv.close(r));
  return port;
}

/** Instrument DU TEST, ecrit a part de celui du superviseur : ecoutes LISTEN sur un port. */
function ecoutesSur(port) {
  let n = 0;
  for (const f of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    let txt;
    try {
      txt = fs.readFileSync(f, "utf8");
    } catch {
      continue;
    }
    for (const ligne of txt.split("\n").slice(1)) {
      const c = ligne.trim().split(/\s+/);
      if (c.length >= 10 && c[3] === "0A" && parseInt(c[1].split(":").pop(), 16) === port) n++;
    }
  }
  return n;
}

/** Processus portant ROSTER_WORKSPACE=<ws> : ce superviseur, ses agents, ses demons. */
function marques(ws) {
  const out = [];
  for (const pid of fs.readdirSync("/proc").filter((e) => /^\d+$/.test(e))) {
    try {
      const env = fs.readFileSync(`/proc/${pid}/environ`, "utf8").split("\0");
      if (!env.includes(`ROSTER_WORKSPACE=${ws}`)) continue;
      const cmd = fs.readFileSync(`/proc/${pid}/cmdline`, "utf8").replace(/\0/g, " ");
      out.push({ pid: Number(pid), cmd, env });
    } catch {
      /* processus disparu */
    }
  }
  return out;
}

async function demarrerSuperviseur(nom, envSup) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), `roster-demons-${nom}-`));
  const ports = { qmd: await portLibre(), vault: await portLibre(), mobile: await portLibre() };
  const events = [];
  const proc = spawn("node", [SUP], {
    stdio: ["pipe", "pipe", "inherit"],
    env: {
      ...process.env,
      ROSTER_WORKSPACE: ws,
      ROSTER_CHILD_PATH: SPY,
      ROSTER_SPY_LOG: path.join(ws, "spy.jsonl"),
      ROSTER_QMD_HTTP_PORT: String(ports.qmd),
      ROSTER_VAULT_HTTP_PORT: String(ports.vault),
      ROSTER_MOBILE_PORT: String(ports.mobile),
      ...envSup,
    },
  });
  const send = makeWriter(proc.stdin);
  const pending = new Map();
  let nextId = 1;
  const pret = new Promise((resolve) => {
    readJsonLines(proc.stdout, (msg) => {
      if (typeof msg.id === "number") {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error.message));
        return;
      }
      if (msg.event) events.push(msg);
      if (msg.event === "supervisor.ready") resolve();
    });
  });
  const rpc = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      send({ id, method, params });
    });
  await pret;
  return { ws, ports, proc, events, rpc };
}

/** Cree et demarre un agent (enfant espion), puis rend les URL de demon de SON environnement. */
async function urlsDunAgent(sup, slug) {
  await sup.rpc("agent.create", { slug, name: slug });
  await sup.rpc("agent.start", { agent: slug });
  const fin = Date.now() + 10_000;
  while (Date.now() < fin) {
    const agent = marques(sup.ws).find((p) => p.cmd.includes("spy-child.mjs"));
    if (agent) {
      return {
        pid: agent.pid,
        qmd: agent.env.find((v) => v.startsWith("ROSTER_QMD_HTTP_URL=")) ?? null,
        vault: agent.env.find((v) => v.startsWith("ROSTER_VAULT_HTTP_URL=")) ?? null,
      };
    }
    await dodo(100);
  }
  return null;
}

async function arreterParStdin(sup) {
  sup.proc.stdin.end();
  await new Promise((r) => (sup.proc.exitCode !== null ? r() : sup.proc.on("exit", r)));
}

/** Filet : un run sabote ne doit rien laisser derriere lui. PID exacts, marque relue. */
function nettoyer(sup) {
  for (const p of marques(sup.ws)) {
    try {
      process.kill(p.pid, "SIGKILL");
    } catch {
      /* deja parti */
    }
  }
  fs.rmSync(sup.ws, { recursive: true, force: true });
}

const ready = (sup, nom) => sup.events.filter((e) => e.event === `${nom}.http-ready`);
const echecs = (sup, nom) => sup.events.filter((e) => e.event === `${nom}.http-echec`);

// ---------- T : TEMOIN, un demon sain donne ses URL, et l'agent les recoit ----------
// ---------- S : la fin de stdin arrete les demons ----------
{
  const sup = await demarrerSuperviseur("sain", {
    ROSTER_QMD_BIN: DOUBLURE,
    ROSTER_MCP_PROXY_BIN: DOUBLURE,
    DEMON_DOUBLURE_MODE: "ecoute",
  });
  try {
    const fin = Date.now() + 10_000;
    while (Date.now() < fin && (ready(sup, "qmd").length === 0 || ready(sup, "vault").length === 0)) await dodo(100);
    const rq = ready(sup, "qmd")[0]?.params;
    const rv = ready(sup, "vault")[0]?.params;
    check(
      rq?.propriete === "mesuree" && rv?.propriete === "mesuree",
      `T1 (temoin): deux demons sains sont prets, propriete du port MESUREE (qmd=${JSON.stringify(rq)}, vault=${JSON.stringify(rv)})`
    );
    const urls = await urlsDunAgent(sup, "lecteur");
    check(
      Boolean(urls?.qmd) && Boolean(urls?.vault),
      `T2 (temoin): l'agent forke recoit les deux URL - l'instrument voit une URL quand elle existe (${JSON.stringify(urls)})`
    );

    const avant = marques(sup.ws).filter((p) => p.cmd.includes("demon-partage-doublure"));
    check(
      avant.length === 2 && ecoutesSur(sup.ports.qmd) === 1 && ecoutesSur(sup.ports.vault) === 1,
      `S0 (temoin): avant l'arret, 2 demons marques vivants et 2 ecoutes (demons=${avant.length}, ecoutes=${ecoutesSur(sup.ports.qmd)}+${ecoutesSur(sup.ports.vault)})`
    );
    await arreterParStdin(sup);
    await dodo(1500);
    const demonsApres = marques(sup.ws).filter((p) => p.cmd.includes("demon-partage-doublure"));
    const tousApres = marques(sup.ws);
    check(
      demonsApres.length === 0,
      `S1: apres la fin de stdin, 0 demon marque (${demonsApres.map((p) => p.pid).join(", ") || "aucun"})`
    );
    check(
      tousApres.length === 0,
      `S1b: ... et 0 processus marque de ce superviseur, agent compris (${tousApres.map((p) => `${p.pid} ${p.cmd.slice(0, 50)}`).join(" | ") || "aucun"})`
    );
    check(
      ecoutesSur(sup.ports.qmd) === 0 && ecoutesSur(sup.ports.vault) === 0,
      `S2: apres la fin de stdin, 0 ecoute sur les deux ports (${ecoutesSur(sup.ports.qmd)}+${ecoutesSur(sup.ports.vault)})`
    );
  } finally {
    if (sup.proc.exitCode === null) await arreterParStdin(sup);
    nettoyer(sup);
  }
}

// ---------- P : un port tenu par un ETRANGER ne donne ni ready ni URL ----------
{
  const qmdEtranger = await portLibre();
  const vaultEtranger = await portLibre();
  const etrangers = [];
  for (const port of [qmdEtranger, vaultEtranger]) {
    const srv = net.createServer((sock) => sock.destroy());
    await new Promise((r) => srv.listen(port, "127.0.0.1", r));
    etrangers.push(srv);
  }
  const sup = await demarrerSuperviseur("etranger", {
    ROSTER_QMD_BIN: DOUBLURE,
    ROSTER_MCP_PROXY_BIN: DOUBLURE,
    DEMON_DOUBLURE_MODE: "sans-liaison",
    ROSTER_QMD_HTTP_PORT: String(qmdEtranger),
    ROSTER_VAULT_HTTP_PORT: String(vaultEtranger),
  });
  try {
    await dodo(2500);
    const doublures = marques(sup.ws).filter((p) => p.cmd.includes("demon-partage-doublure"));
    check(
      doublures.length === 2 && ecoutesSur(qmdEtranger) === 1 && ecoutesSur(vaultEtranger) === 1,
      `P0 (temoin): les ports sont tenus par un etranger et les deux demons sont VIVANTS, donc la seule chose qui peut refuser l'URL est la propriete (demons=${doublures.length})`
    );
    check(
      ready(sup, "qmd").length === 0 && ready(sup, "vault").length === 0,
      `P1: aucun ready pour un port tenu par un etranger (qmd=${ready(sup, "qmd").length}, vault=${ready(sup, "vault").length})`
    );
    const urls = await urlsDunAgent(sup, "lecteur");
    check(
      urls !== null && urls.qmd === null && urls.vault === null,
      `P2: l'agent forke ne recoit aucune URL de demon partage (${JSON.stringify(urls)})`
    );
  } finally {
    if (sup.proc.exitCode === null) await arreterParStdin(sup);
    nettoyer(sup);
    for (const srv of etrangers) srv.close();
  }
}

// ---------- E : un binaire introuvable ne donne ni ready ni URL ----------
{
  const sup = await demarrerSuperviseur("enoent", {
    ROSTER_QMD_BIN: ABSENT,
    ROSTER_MCP_PROXY_BIN: ABSENT,
  });
  try {
    await dodo(2500);
    const codes = [...echecs(sup, "qmd"), ...echecs(sup, "vault")].map((e) => e.params?.code ?? e.params?.message);
    check(
      echecs(sup, "qmd").length >= 1 && echecs(sup, "vault").length >= 1,
      `E0 (temoin): les deux lancements ont bien echoue, le scenario a exerce ENOENT (${JSON.stringify(codes)})`
    );
    check(
      ready(sup, "qmd").length === 0 && ready(sup, "vault").length === 0,
      `E1: aucun ready sur un binaire introuvable (qmd=${ready(sup, "qmd").length}, vault=${ready(sup, "vault").length})`
    );
    const urls = await urlsDunAgent(sup, "lecteur");
    check(
      urls !== null && urls.qmd === null && urls.vault === null,
      `E2: l'agent forke ne recoit aucune URL de demon partage (${JSON.stringify(urls)})`
    );
  } finally {
    if (sup.proc.exitCode === null) await arreterParStdin(sup);
    nettoyer(sup);
  }
}

console.log(
  failures === 0
    ? "\nDEMONS PARTAGES : T, S, P, E = PASS"
    : `\nDEMONS PARTAGES : ${failures} echec(s)`
);
process.exit(failures === 0 ? 0 : 1);
