// Vecteur ECOUTE REELLE D'UN CANAL DEMARRE : "demarre" veut dire "ecoute".
//
// Mesure du 22/07 (exercice reel, @RosterExerciceBot) : la boucle de poll du
// connecteur (conn.start) n'etait appelee NULLE PART. startConnector
// enregistrait le connecteur sans lancer l'ecoute ; seul le RPC channel.poll
// - pilote par les harnais de test - faisait vivre le canal. En production,
// un canal demarre a l'ecran etait SOURD, et l'ecran disait "demarre".
// Toutes les verifications reelles du 21/07 passaient PAR le RPC : le
// mecanisme etait teste, son declenchement ne l'etait pas. Encore "il
// manque le verbe, pas le mecanisme".
//
// Ce vecteur exige qu'un canal demarre recoive SANS qu'aucun channel.poll ne
// soit appele, et qu'un canal arrete cesse VRAIMENT d'interroger.
//
// Usage : node test-channel-ecoute.mjs
// Falsification : ROSTER_SABOTAGE=canal-boucle-morte node test-channel-ecoute.mjs
//   (E1 doit rougir ; E0 reste vert, c'est le controle de l'instrument)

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

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-canal-ecoute-"));
const AGENT = "assistant";
const PORT = 8798;
const MOCK_STATE = path.join(WS, "tg-mock-state.json");
const JETON_FACTICE = "1234567890:AAaaFACTICEfacticeFACTICEfactice0000000";
const CHAT = 4242;

fs.mkdirSync(path.join(WS, "agents", AGENT), { recursive: true });
fs.writeFileSync(
  path.join(WS, "agents", AGENT, "agent.json"),
  JSON.stringify({ slug: AGENT, name: "Assistant", allowed_tools: ["Read"] }, null, 2) + "\n"
);
fs.writeFileSync(path.join(WS, "agents", AGENT, "CLAUDE.md"), "# agent de test\n");
// Une vraie forme d'update (capturee en e2e le 21/07), servie par le mock.
fs.writeFileSync(
  MOCK_STATE,
  JSON.stringify(
    {
      updates: [
        {
          update_id: 1,
          message: {
            message_id: 501,
            date: 1_770_000_000,
            chat: { id: CHAT, type: "private" },
            from: { id: CHAT, first_name: "Test" },
            text: "bonjour, je suis un inconnu",
          },
        },
      ],
      calls: [],
    },
    null,
    2
  ) + "\n"
);

try {
  execSync(`fuser -k ${PORT}/tcp 2>/dev/null`);
} catch {
  /* port libre */
}

const bridge = spawn("node", [path.join(__dirname, "src", "dev-bridge.mjs")], {
  stdio: ["ignore", "pipe", "inherit"],
  env: {
    ...process.env,
    ROSTER_WORKSPACE: WS,
    ROSTER_BRIDGE_PORT: String(PORT),
    ROSTER_TG_TRANSPORT: path.join(__dirname, "test", "telegram-mock.mjs"),
    ROSTER_TG_MOCK_STATE: MOCK_STATE,
  },
});

const lireMock = () => JSON.parse(fs.readFileSync(MOCK_STATE, "utf8"));
const lireAllow = () => {
  const p = path.join(WS, "connectors", "tg-ecoute", "allowlist.json");
  if (!fs.existsSync(p)) return { chats: {}, pending: {} };
  return JSON.parse(fs.readFileSync(p, "utf8"));
};
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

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

try {
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("dev-bridge timeout")), 10_000);
    bridge.stdout.on("data", (d) => {
      if (String(d).includes("ws://")) {
        clearTimeout(t);
        resolve();
      }
    });
  });

  // E0 : controle de l'instrument. AVANT toute creation, aucun canal n'existe,
  // donc rien ne doit avoir interroge le transport - si des appels existent
  // deja, le decor est faux et E1 ne prouverait rien. Sous l'always-on (lot B),
  // channel.create DEMARRE le canal : il n'y a plus de fenetre inerte entre
  // create et start, le controle du decor se prend donc AVANT la creation.
  check(
    lireMock().calls.filter((c) => c.method === "getUpdates").length === 0,
    "E0: avant toute creation, aucun getUpdates n'est parti (decor sain)"
  );

  await rpc("channel.create", { name: "ecoute", agent: AGENT, token: JETON_FACTICE });

  // E1 : LE defaut. On demarre, on ne pilote RIEN, et l'update doit arriver
  // en attente d'appairage toute seule - c'est la boucle du connecteur qui
  // doit la chercher. Attente BORNEE : un canal sourd fait rougir, pas
  // suspendre.
  await rpc("channel.start", { connector: "ecoute" });
  const t0 = Date.now();
  let vue = false;
  while (Date.now() - t0 < 10_000) {
    if (Object.keys(lireAllow().pending ?? {}).length > 0) {
      vue = true;
      break;
    }
    await attendre(250);
  }
  check(vue, "E1: canal demarre, AUCUN channel.poll pilote -> l'update arrive quand meme");
  check(
    lireMock().calls.filter((c) => c.method === "getUpdates").length > 0,
    "E1: et c'est bien la boucle qui a interroge le transport"
  );

  // E2 : la boucle est CADENCEE, pas chaude. Avec un transport instantane
  // (le mock), une boucle sans plancher ferait des milliers d'appels par
  // seconde.
  const n1 = lireMock().calls.filter((c) => c.method === "getUpdates").length;
  await attendre(3_000);
  const n2 = lireMock().calls.filter((c) => c.method === "getUpdates").length;
  check(
    n2 - n1 <= 8,
    `E2: cadence bornee (${n2 - n1} polls en 3s, attendu <= 8 - pas de boucle chaude)`
  );

  // E3 : l'arret arrete VRAIMENT. Apres channel.stop, plus aucun appel ne
  // part - un canal arrete qui interroge encore est un etat qui survit a
  // l'evenement qu'il decrit.
  await rpc("channel.stop", { connector: "ecoute" });
  await attendre(1_000);
  const n3 = lireMock().calls.filter((c) => c.method === "getUpdates").length;
  await attendre(3_000);
  const n4 = lireMock().calls.filter((c) => c.method === "getUpdates").length;
  check(n4 === n3, `E3: apres l'arret, plus AUCUN getUpdates (recu ${n4 - n3} de plus)`);

  // E4 : relance apres arret - la boucle repart, sans re-demander
  // l'appairage deja en attente (l'offset a ete consomme).
  await rpc("channel.start", { connector: "ecoute" });
  await attendre(2_500);
  const n5 = lireMock().calls.filter((c) => c.method === "getUpdates").length;
  check(n5 > n4, "E4: apres relance, la boucle interroge de nouveau");
  check(
    Object.keys(lireAllow().pending ?? {}).length === 1,
    "E4: et l'appairage en attente n'est PAS re-demande (toujours UNE entree, pas deux)"
  );
} finally {
  bridge.kill();
  fs.rmSync(WS, { recursive: true, force: true });
}

if (echecs) {
  console.error(`\n${echecs} echec(s)`);
  process.exit(1);
}
console.log("\ntest-channel-ecoute : tout est vert");
