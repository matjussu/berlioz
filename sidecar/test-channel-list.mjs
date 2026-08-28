// Vecteur CHANNEL.LIST : l'ecran des canaux doit montrer la verite du DISQUE.
//
// Defaut au registre (audit du 22/07) : aucun verbe ne liste les canaux. Un
// canal cree puis jamais demarre disparait de l'ecran au redemarrage, alors
// qu'il existe sur le disque. L'etat d'interface ne connaissait que les
// canaux VIVANTS (evenements channel.*).
//
// channel.list est en LECTURE SEULE : lister ne demarre rien, ne repare
// rien, ne supprime rien.
//
// Usage : node test-channel-list.mjs
// Falsification : rejouer L3 sur le code sans channel.list (methode
// inconnue) - c'est l'etat du commit precedent, mesure avant ecriture.

import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let echecs = 0;
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) echecs++;
};

// Discipline : JAMAIS le workspace reel.
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-channel-list-"));
const AGENT = "agent-canal";
const PORT = 8797;
const MOCK_STATE = path.join(WS, "tg-mock-state.json");
const JETON_FACTICE = "1234567890:AAaaFACTICEfacticeFACTICEfactice0000000";

fs.mkdirSync(path.join(WS, "agents", AGENT), { recursive: true });
fs.writeFileSync(
  path.join(WS, "agents", AGENT, "agent.json"),
  JSON.stringify({ slug: AGENT, name: "Agent Canal", allowed_tools: ["Read"] }, null, 2) + "\n"
);
fs.writeFileSync(path.join(WS, "agents", AGENT, "CLAUDE.md"), "# agent de test\n");
fs.writeFileSync(MOCK_STATE, JSON.stringify({ updates: [], calls: [] }, null, 2) + "\n");

try {
  execSync(`fuser -k ${PORT}/tcp 2>/dev/null`);
} catch {
  /* port libre */
}

const ENV = {
  ...process.env,
  ROSTER_WORKSPACE: WS,
  ROSTER_BRIDGE_PORT: String(PORT),
  ROSTER_TG_TRANSPORT: path.join(__dirname, "test", "telegram-mock.mjs"),
  ROSTER_TG_MOCK_STATE: MOCK_STATE,
};

function spawnBridge() {
  return spawn("node", [path.join(__dirname, "src", "dev-bridge.mjs")], {
    stdio: ["ignore", "pipe", "inherit"],
    env: ENV,
  });
}

function attendreDemarrage(bridge) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("dev-bridge timeout")), 10_000);
    bridge.stdout.on("data", (d) => {
      if (String(d).includes("ws://")) {
        clearTimeout(t);
        resolve();
      }
    });
  });
}

/** RPC ephemere borne : ouvre, demande, referme. Ne se suspend jamais. */
async function rpc(method, params) {
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  await new Promise((r, j) => {
    const t = setTimeout(() => j(new Error("ouverture du pont sans reponse")), 5_000);
    ws.addEventListener("open", () => {
      clearTimeout(t);
      r();
    });
    ws.addEventListener("error", () => {
      clearTimeout(t);
      j(new Error("pont injoignable"));
    });
  });
  try {
    return await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 10_000);
      ws.addEventListener("message", (e) => {
        for (const ligne of String(e.data).split("\n").filter(Boolean)) {
          let m;
          try {
            m = JSON.parse(ligne);
          } catch {
            continue;
          }
          if (m.id === 1) {
            clearTimeout(t);
            m.ok ? resolve(m.result) : reject(new Error(m.error?.message ?? "echec"));
          }
        }
      });
      ws.send(JSON.stringify({ id: 1, method, params }));
    });
  } finally {
    ws.close();
  }
}

let bridge = spawnBridge();
try {
  await attendreDemarrage(bridge);

  // ---------- L1 : a vide, la liste rend zero ----------
  // Le compteur tourne A VIDE d'abord : systeme sans canal, il doit rendre
  // une liste vide - pas une erreur, pas une invention.
  {
    const liste = await rpc("channel.list", undefined);
    check(Array.isArray(liste) && liste.length === 0, "L1: aucun canal -> liste vide");
  }

  // ---------- L2 : un canal cree apparait, avec son etat honnete ----------
  {
    await rpc("channel.create", { name: "canal-un", agent: AGENT, token: JETON_FACTICE });
    const liste = await rpc("channel.list", undefined);
    check(liste.length === 1, "L2: le canal cree apparait dans la liste");
    const c = liste[0] ?? {};
    check(c.slug === "tg:canal-un", `L2: son slug est celui du moteur (${c.slug})`);
    check(c.agent === AGENT, "L2: il est rattache a son agent");
    // Always-on (lot B, 28/08) : channel.create auto-demarre le canal. L'etat
    // "cree, non demarre" n'existe plus par la creation normale ; ici started
    // est VRAI, honnetement rendu (pas absent). L5 garde le temoin de l'etat
    // non-heureux (une entree illisible signalee).
    check(c.started === true, "L2: cree -> auto-demarre (always-on) -> started est VRAI, honnetement rendu");
    check(Boolean(c.created), "L2: sa date de creation est rendue");
    const brut = JSON.stringify(liste);
    check(
      !brut.includes(JETON_FACTICE) && !brut.includes("token"),
      "L2: ni jeton ni empreinte de jeton dans la liste (aucune cle token*)"
    );
  }

  // ---------- L3 : LE defaut du registre - la liste survit au redemarrage ----------
  {
    bridge.kill();
    await new Promise((r) => bridge.on("exit", r));
    bridge = spawnBridge();
    await attendreDemarrage(bridge);
    const liste = await rpc("channel.list", undefined);
    check(
      liste.length === 1 && liste[0]?.slug === "tg:canal-un",
      "L3: apres redemarrage du moteur, le canal du disque est TOUJOURS liste"
    );
    // Always-on : le canal n'est plus seulement PRESENT apres restart, il est
    // REPRIS au boot (reprendreConnecteurs). Present ET demarre, pas un souvenir
    // mort ni un canal sourd qu'il faudrait relancer a la main.
    check(
      liste[0]?.started === true,
      "L3: et il est REPRIS au boot (always-on) - present ET demarre, pas a relancer a la main"
    );
  }

  // ---------- L4 : re-demarrer un canal deja auto-demarre est idempotent ----------
  {
    await rpc("channel.start", { connector: "canal-un" });
    const liste = await rpc("channel.list", undefined);
    check(liste[0]?.started === true, "L4: channel.start sur un canal deja auto-demarre reste started=vrai (idempotent)");
  }

  // ---------- L5 : un connector.json illisible ne confisque pas la liste ----------
  // Lecon META : une entree cassee se SIGNALE, elle ne fait ni jeter la
  // liste entiere, ni disparaitre en silence.
  {
    const casse = path.join(WS, "connectors", "tg-canal-casse");
    fs.mkdirSync(casse, { recursive: true });
    fs.writeFileSync(path.join(casse, "connector.json"), "{ pas du json");
    const liste = await rpc("channel.list", undefined);
    check(liste.length === 2, "L5: la liste rend les DEUX entrees, la cassee comprise");
    const abime = liste.find((c) => c.slug === "tg:canal-casse");
    check(
      abime?.unreadable === true && typeof abime?.error === "string",
      "L5: l'entree illisible est SIGNALEE (unreadable + erreur nommee)"
    );
    check(
      liste.find((c) => c.slug === "tg:canal-un")?.started === true,
      "L5: ...sans abimer les entrees saines"
    );
    fs.rmSync(casse, { recursive: true, force: true });
  }

  // ---------- L6 : lister n'a RIEN mute ----------
  // Lecture seule exigee par l'ordre : on fige le disque avant, on compare
  // apres. Un list qui repare ou nettoie en douce est une mutation cachee.
  {
    const dir = path.join(WS, "connectors", "tg-canal-un");
    const avant = fs.readFileSync(path.join(dir, "connector.json"), "utf8");
    await rpc("channel.list", undefined);
    const apres = fs.readFileSync(path.join(dir, "connector.json"), "utf8");
    check(avant === apres, "L6: lister ne modifie pas connector.json (lecture seule)");
  }
} finally {
  bridge.kill();
  fs.rmSync(WS, { recursive: true, force: true });
}

if (echecs) {
  console.error(`\n${echecs} echec(s)`);
  process.exit(1);
}
console.log("\ntest-channel-list : tout est vert");
