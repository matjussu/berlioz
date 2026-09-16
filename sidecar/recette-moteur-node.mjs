// RECETTE : LE NODE DU MOTEUR DANS LES CONDITIONS DE LA PROD (ordre 2026-09-15-1243).
//
// Script de POSTE, comme recette-tailnet.mjs : il suppose la machine de Matteo
// (/usr/bin/node en v20, un node >= 22 sous nvm, qmd et mcpvault installes). Il
// reproduit le lancement de la prod sans l'app : le pont est lance par le node
// de l'app (/usr/bin/node), avec `env -i HOME` et le PATH qu'un `bash -lc` donne
// (celui de `wsl.exe -e bash -lc`, sans nvm). Ports LIBRES, espace jetable :
// jamais 8790, 8792, 9800 ni 9810.
//
// SCENARIO v22 (sans interrupteur) :
//   R0 temoin : le pont tourne bien sur le node de l'app, et le PATH de prod ne
//      mene pas a un node >= 22 (sinon la recette ne prouverait rien) ;
//   R1 le superviseur tourne sur le node >= 22 resolu (/proc/<pid>/exe), et
//      l'evenement moteur.node le dit ;
//   R2 aucun demon partage (PR 4 du 16/09) : les processus du moteur n'ecoutent
//      sur AUCUN port hors de celui du pont, 9800 et 9810 compris, mesure pendant
//      que l'agent tourne ; temoin : le port du pont est bien vu par l'instrument ;
//   R3 un agent forke ne recoit AUCUNE URL de demon partage ;
//   R4 un agent qui declare qmd en STDIO (config de type jarvis) obtient un qmd
//      qui repond au MCP initialize, et ce qmd tourne sur le node >= 22 ;
//   R5 SIGTERM sur le pont : 0 processus marque, 0 ecoute.
// SCENARIO INTERRUPTEUR (`systeme` dans moteur-node.conf) :
//   I1 le superviseur tourne sur le node du PATH de prod, et l'evenement le dit ;
//   I2 aucun demon partage non plus, meme mesure que R2 ;
//   I3 SIGTERM sur le pont : 0 processus marque, 0 ecoute.
//
// Usage : node sidecar/recette-moteur-node.mjs   (exit 0 vert, 1 rouge, 2 non mesurable)
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resoudreNodeMoteur, lireVersion } from "./src/node-moteur.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(__dirname, "..");
const HOME = os.homedir();
const NODE_APP = process.env.RECETTE_NODE_APP || "/usr/bin/node";
const ENFANT = path.join(__dirname, "test/qmd-stdio-child.mjs");
const PATH_PROD = execSync(`env -i HOME=${HOME} bash -lc 'echo $PATH'`, { encoding: "utf8" }).trim();
const NODE_PATH_PROD = execSync(`env -i HOME=${HOME} PATH="${PATH_PROD}" bash -c 'command -v node'`, { encoding: "utf8" }).trim();

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures++;
  return ok;
};
const dodo = (ms) => new Promise((r) => setTimeout(r, ms));
const lire = (pid, f) => {
  try {
    return fs.readFileSync(`/proc/${pid}/${f}`, "utf8");
  } catch {
    return null;
  }
};
const exeDe = (pid) => {
  try {
    return fs.readlinkSync(`/proc/${pid}/exe`);
  } catch {
    return null;
  }
};
async function portLibre() {
  const s = net.createServer();
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  const { port } = s.address();
  await new Promise((r) => s.close(r));
  return port;
}
/** Ports en ecoute tenus par l'un des `pids` : inode LISTEN de /proc/net/tcp[6] retrouve dans /proc/<pid>/fd. */
function portsTenusPar(pids) {
  const portDInode = new Map();
  for (const f of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    let txt = "";
    try {
      txt = fs.readFileSync(f, "utf8");
    } catch {
      continue;
    }
    for (const l of txt.split("\n").slice(1)) {
      const c = l.trim().split(/\s+/);
      if (c.length >= 10 && c[3] === "0A") portDInode.set(c[9], parseInt(c[1].split(":").pop(), 16));
    }
  }
  const ports = new Set();
  for (const pid of pids) {
    let fds = [];
    try {
      fds = fs.readdirSync(`/proc/${pid}/fd`);
    } catch {
      continue;
    }
    for (const fd of fds) {
      try {
        const m = fs.readlinkSync(`/proc/${pid}/fd/${fd}`).match(/^socket:\[(\d+)\]$/);
        if (m && portDInode.has(m[1])) ports.add(portDInode.get(m[1]));
      } catch {
        /* fd ferme entre deux lectures */
      }
    }
  }
  return [...ports].sort((a, b) => a - b);
}
/** Nombre de sockets LISTEN sur `port`, lu dans /proc/net/tcp et tcp6. */
function ecoutes(port) {
  let n = 0;
  for (const f of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    let txt = "";
    try {
      txt = fs.readFileSync(f, "utf8");
    } catch {
      continue;
    }
    for (const l of txt.split("\n").slice(1)) {
      const c = l.trim().split(/\s+/);
      if (c.length >= 10 && c[3] === "0A" && parseInt(c[1].split(":").pop(), 16) === port) n++;
    }
  }
  return n;
}
const marques = (ws) =>
  fs.readdirSync("/proc").filter((d) => /^\d+$/.test(d)).filter((p) => (lire(p, "environ") ?? "").split("\0").includes(`ROSTER_WORKSPACE=${ws}`));

// Ce que la resolution DOIT choisir sur ce poste, calcule sans l'environnement de
// la recette. Sans node >= 22, la recette ne peut rien prouver : non mesurable.
const attendu = resoudreNodeMoteur({ env: { HOME }, home: HOME, espace: "/nonexistent" });
if (attendu.mode !== "v22") {
  console.log(`NON MESURABLE : aucun node >= 22 sur ce poste (${attendu.messages.join(" ; ")})`);
  process.exit(2);
}

async function scenario(nom, { interrupteur = null } = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), `roster-recette-node-${nom}-`));
  if (interrupteur !== null) fs.writeFileSync(path.join(ws, "moteur-node.conf"), interrupteur);
  const ports = { pont: await portLibre(), mobile: await portLibre() };
  const journal = path.join(ws, "enfant.jsonl");
  const pont = spawn(NODE_APP, ["sidecar/src/dev-bridge.mjs"], {
    cwd: RACINE,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      HOME,
      PATH: PATH_PROD,
      ROSTER_WORKSPACE: ws,
      ROSTER_BRIDGE_PORT: String(ports.pont),
      ROSTER_MOBILE_PORT: String(ports.mobile),
      ROSTER_CHILD_PATH: ENFANT,
      ROSTER_SPY_LOG: journal,
    },
  });
  let stderr = "";
  pont.stderr.on("data", (b) => (stderr += b));
  const r = { ws, ports, pontPid: pont.pid, events: [] };
  let socket = null;
  try {
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`pont sans ws:// en 20 s : ${stderr.slice(-300)}`)), 20_000);
      pont.stdout.on("data", (b) => {
        if (String(b).includes("ws://")) {
          clearTimeout(t);
          resolve();
        }
      });
    });
    socket = new WebSocket(`ws://127.0.0.1:${ports.pont}`);
    const pending = new Map();
    let id = 1;
    await new Promise((res, rej) => {
      socket.addEventListener("open", res);
      socket.addEventListener("error", () => rej(new Error("ws")));
    });
    socket.addEventListener("message", (e) => {
      for (const l of String(e.data).split("\n").filter(Boolean)) {
        let m;
        try {
          m = JSON.parse(l);
        } catch {
          continue;
        }
        if (typeof m.id === "number" && pending.has(m.id)) {
          pending.get(m.id)(m);
          pending.delete(m.id);
        } else if (m.event) r.events.push(m);
      }
    });
    r.rpc = (method, params) =>
      new Promise((resolve) => {
        const i = id++;
        pending.set(i, resolve);
        socket.send(JSON.stringify({ id: i, method, params }) + "\n");
      });
    const finPret = Date.now() + 20_000;
    while (Date.now() < finPret && !r.events.some((e) => e.event === "supervisor.ready")) await dodo(200);
    await dodo(2000); // laisse a tout demon eventuel le temps d'ecouter : l'absence doit se mesurer apres
    r.pontExe = exeDe(pont.pid);
    r.supPid = marques(ws).find((p) => (lire(p, "cmdline") ?? "").includes("supervisor.mjs"));
    r.supExe = r.supPid ? exeDe(r.supPid) : null;
    r.nodeMoteur = r.events.find((e) => e.event === "moteur.node")?.params ?? null;
    if (interrupteur === null) {
      await r.rpc("agent.create", { slug: "jarvis-recette", name: "jarvis-recette" });
      r.start = await r.rpc("agent.start", { agent: "jarvis-recette" });
      const finAgent = Date.now() + 40_000;
      while (Date.now() < finAgent) {
        const lignes = (() => { try { return fs.readFileSync(journal, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } })();
        r.agent = lignes.find((l) => l.urls) ?? null;
        r.qmdStdio = lignes.find((l) => l.qmdStdio)?.qmdStdio ?? null;
        if (r.agent && r.qmdStdio) break;
        await dodo(250);
      }
    }
    // Mesure d'ecoute PENDANT la vie du moteur (et de l'agent, s'il a demarre).
    r.portsMoteur = portsTenusPar(marques(ws));
  } catch (e) {
    r.erreur = String(e?.message || e);
  } finally {
    socket?.close();
    pont.kill("SIGTERM");
    await new Promise((res) => (pont.exitCode !== null ? res() : pont.on("exit", res)));
    await dodo(2500);
    r.apres = { marques: marques(ws), ecoutes: ecoutes(ports.pont) };
    for (const p of r.apres.marques) {
      try {
        process.kill(Number(p), "SIGKILL");
      } catch {
        /* deja parti */
      }
    }
    fs.rmSync(ws, { recursive: true, force: true });
  }
  return r;
}

// ---------- scenario v22 ----------
{
  const r = await scenario("v22");
  if (r.erreur) console.log(`  (erreur du scenario : ${r.erreur})`);
  const versionPathProd = lireVersion(NODE_PATH_PROD);
  check(
    r.pontExe === fs.realpathSync(NODE_APP) && (versionPathProd?.majeure ?? 0) < 22,
    `R0 (temoin): le pont tourne sur le node de l'app (${r.pontExe}), et le PATH de prod mene a ${NODE_PATH_PROD} ${versionPathProd?.texte} < 22`
  );
  check(
    r.supExe === fs.realpathSync(attendu.bin) && r.nodeMoteur?.mode === "v22" && r.nodeMoteur?.bin === attendu.bin,
    `R1: le superviseur tourne sur ${attendu.bin} ${attendu.version} (exe=${r.supExe}), et moteur.node le dit (${JSON.stringify(r.nodeMoteur && { mode: r.nodeMoteur.mode, source: r.nodeMoteur.source, bin: r.nodeMoteur.bin })})`
  );
  check(
    JSON.stringify(r.portsMoteur) === JSON.stringify([r.ports.pont]),
    `R2: aucun demon partage : les processus du moteur n'ecoutent que sur le port du pont ${r.ports.pont} (ecoutes tenues=${JSON.stringify(r.portsMoteur)} ; temoin : le pont y est)`
  );
  check(
    r.agent !== null && r.agent !== undefined && Object.keys(r.agent.urls ?? {}).length === 0,
    `R3: l'agent forke ne recoit aucune URL de demon partage (${JSON.stringify(r.agent?.urls ?? null)}, agent sur ${r.agent?.agentNode} ${r.agent?.agentVersion})`
  );
  check(
    r.qmdStdio?.ok === true && r.qmdStdio?.qmdExe === fs.realpathSync(attendu.bin),
    `R4: un agent a qmd en STDIO obtient un qmd qui repond, sur le node >= 22 (${JSON.stringify(r.qmdStdio)})`
  );
  check(
    r.apres.marques.length === 0 && r.apres.ecoutes === 0,
    `R5: SIGTERM sur le pont : 0 processus marque, 0 ecoute (marques=${r.apres.marques.join(",") || "aucun"}, ecoutes=${r.apres.ecoutes})`
  );
}

// ---------- scenario interrupteur ----------
{
  const r = await scenario("interrupteur", { interrupteur: "systeme\n" });
  if (r.erreur) console.log(`  (erreur du scenario : ${r.erreur})`);
  check(
    r.supExe === fs.realpathSync(NODE_PATH_PROD) && r.nodeMoteur?.mode === "systeme" && r.nodeMoteur?.source === "interrupteur",
    `I1: interrupteur systeme : le superviseur tourne sur le node du PATH de prod (exe=${r.supExe}), et moteur.node le dit (${JSON.stringify(r.nodeMoteur && { mode: r.nodeMoteur.mode, source: r.nodeMoteur.source, messages: r.nodeMoteur.messages })})`
  );
  check(
    JSON.stringify(r.portsMoteur) === JSON.stringify([r.ports.pont]),
    `I2: aucun demon partage : les processus du moteur n'ecoutent que sur le port du pont ${r.ports.pont} (ecoutes tenues=${JSON.stringify(r.portsMoteur)})`
  );
  check(
    r.apres.marques.length === 0 && r.apres.ecoutes === 0,
    `I3: SIGTERM sur le pont : 0 processus marque, 0 ecoute (marques=${r.apres.marques.join(",") || "aucun"}, ecoutes=${r.apres.ecoutes})`
  );
}

console.log(failures === 0 ? "\nRECETTE NODE DU MOTEUR : PASS" : `\nRECETTE NODE DU MOTEUR : ${failures} echec(s)`);
process.exit(failures === 0 ? 0 : 1);
