// REGRESSION VISUELLE des messages entrants Telegram dans le fil (lot du
// 2026-08-20). Une seule capture, les TROIS natures de bulle "Vous / via
// Telegram" cote a cote : texte, vocal transcrit, photo.
//
// PIPELINE REEL, pas d'injection d'evenement fabrique : la boucle d'ecoute du
// connecteur polle un transport Bot API mocke + un transport fichier mocke
// (fixture JPEG committee) + un binaire STT STUB, et emet chat.inbound /
// chat.inbound.update par le MEME chemin (emit -> write) que la production. La
// webview les rend. Le meme pipeline est verifie a sec dans
// sidecar/test-messages-telegram-pipeline.mjs.
//
// DETERMINISME : les bulles user ne portent pas d'horloge (seules les bulles
// agent affichent formatRelative). Le texte, la transcription (stub fixe) et
// l'image (fixture fixe) sont figes. L'agent n'est PAS demarre -> aucune
// reponse, donc aucun contenu variable, et zero quota SDK.
//
// FALSIFICATION (regle 9) : supprimer la baseline et relancer avec
// --update-snapshots regenere ; une derive de rendu (palette, disparition d'une
// bulle) rougit. La bulle vocale garde en plus sa preuve fonctionnelle dans le
// vecteur pipeline (transcription "done" reelle, pas un libelle en dur).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, expect } from "../../.claude/verify-kit/test.mjs";
import { settle } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { appMontee, ouvrirAgent } from "./portes.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.resolve(__dirname, "..");
const MOCK = path.join(RACINE, "sidecar/test/telegram-mock.mjs");
const FILE_MOCK = path.join(RACINE, "sidecar/test/telegram-file-mock.mjs");
const STT_STUB = path.join(RACINE, "sidecar/test/berlioz-stt-stub.mjs");
const FIXTURE = path.join(RACINE, "sidecar/test/fixtures/photo.jpg");
// Enfant ESPION : repond "ready" et rien d'autre (aucune session SDK, zero
// quota). Il faut demarrer l'agent pour que la vue Conversation se monte
// (AgentPane affiche StoppedState tant que l'agent est arrete), mais on ne veut
// AUCUNE reponse qui polluerait la capture des bulles entrantes.
const CHILD = path.join(RACINE, "sidecar/test/spy-child.mjs");
const TOKEN = "123456:TEST-TOKEN-FACTICE-ROSTER";
const CHAT = 111;

let pont = null;
let WS = null;
let STATE = null;

test.beforeAll(async () => {
  WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-msg-visual-"));
  STATE = path.join(WS, "mock-state.json");
  fs.writeFileSync(STATE, JSON.stringify({ updates: [], calls: [], sent: [], reactions: [] }) + "\n");
  const portFront = Number(process.env.VITE_BRIDGE_PORT) || null;
  pont = await demarrerPontDeTest({
    workspace: WS,
    portForce: portFront,
    env: {
      ROSTER_TG_TRANSPORT: MOCK,
      ROSTER_TG_FILE_TRANSPORT: FILE_MOCK,
      ROSTER_TG_MOCK_STATE: STATE,
      BERLIOZ_STT_BIN: STT_STUB,
      BERLIOZ_STT_MODEL: FIXTURE,
      ROSTER_POLL_INTERVAL_MS: "200",
      // Filet quota : si un agent demarrait malgre tout, c'est la doublure qui
      // repond, jamais le SDK reel. Ici l'agent n'est PAS demarre de toute facon.
      ROSTER_CHILD_PATH: CHILD,
    },
  });
});

test.afterAll(() => {
  pont?.arreter();
  if (WS) fs.rmSync(WS, { recursive: true, force: true });
});

/** Un appel moteur par le pont (mono-client : une connexion, puis on ferme). */
async function rpc(method, params) {
  const ws = new WebSocket(`ws://localhost:${pont.port}`);
  await new Promise((r, j) => {
    ws.addEventListener("open", r);
    ws.addEventListener("error", () => j(new Error("dev-bridge injoignable")));
  });
  try {
    return await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 15_000);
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

test("messages entrants Telegram : texte, vocal, photo", async ({ page }) => {
  const erreursConsole = [];
  page.on("console", (m) => m.type() === "error" && erreursConsole.push(m.text()));
  page.on("pageerror", (e) => erreursConsole.push(String(e)));

  // Decor moteur : un agent + un canal Telegram sur le transport mocke, chat
  // pre-appaire. Le VERBE du produit cree tout, aucune arborescence inventee.
  await rpc("agent.create", { slug: "jarvis", name: "Jarvis" });
  await rpc("channel.create", { name: "test", agent: "jarvis", token: TOKEN });
  await rpc("channel.start", { connector: "test" });
  await rpc("channel.pairing.approve", { connector: "test", chat_id: CHAT });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForFunction(appMontee, { timeout: 30_000 });
  await ouvrirAgent(page, "Jarvis");

  // On demarre l'agent (enfant espion) pour monter la vue Conversation. Sans
  // ca, AgentPane montre l'ecran "arrete" et le fil n'existe pas dans le DOM.
  await page.click("button:has-text('Reprendre Jarvis')");
  await page.waitForFunction(
    () => {
      const t = document.querySelector("main textarea");
      return t && !t.disabled;
    },
    null,
    { timeout: 30_000 }
  );

  // La page est CONNECTEE : on seme maintenant les updates. Les evenements
  // d'affichage sont live-only, semer avant la connexion les perdrait. La
  // boucle reelle (200 ms) les polle toute seule.
  const base = {
    date: 1_770_000_000,
    chat: { id: CHAT, type: "private" },
    from: { id: CHAT, first_name: "Matteo", username: "matjussu" },
  };
  fs.writeFileSync(
    STATE,
    JSON.stringify({
      updates: [
        { update_id: 10, message: { message_id: 610, ...base, text: "tu peux regarder ce point ?" } },
        {
          update_id: 11,
          message: {
            message_id: 611,
            ...base,
            caption: "le schema dont je parlais",
            photo: [{ file_id: "ph_big", file_size: 5119 }],
          },
        },
        { update_id: 12, message: { message_id: 612, ...base, voice: { file_id: "vo_1", file_size: 4096 } } },
      ],
      calls: [],
      sent: [],
      reactions: [],
    }) + "\n"
  );

  // On attend les TROIS bulles dans leur etat FINAL : texte affiche, image
  // photo peinte (data URI), transcription vocale posee.
  await page.waitForFunction(
    () => {
      const b = document.body.innerText;
      const img = document.querySelector('[data-kind="photo"] img');
      return (
        b.includes("tu peux regarder ce point ?") &&
        b.includes("un vocal de test") &&
        img instanceof HTMLImageElement &&
        img.complete &&
        img.naturalWidth > 0
      );
    },
    null,
    { timeout: 20_000 }
  );
  await settle(page);
  await expect(page).toHaveScreenshot("messages-telegram.png", { fullPage: false });
  expect(erreursConsole, `erreurs console: ${erreursConsole.join(" | ")}`).toEqual([]);
});
