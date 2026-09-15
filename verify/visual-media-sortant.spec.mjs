// REGRESSION VISUELLE des MEDIAS SORTANTS dans le fil (ordre 2026-09-09-1956).
//
// Le fil ne montrait qu'une moitie de conversation : une photo que Matteo
// ENVOIE s'y affichait, une photo que l'agent envoie non. Cette capture fige
// l'autre moitie, avec ses TROIS etats cote a cote - car l'echec compte autant
// que la vignette : avant ce lot, un envoi refuse ne vivait que dans sent.jsonl
// et personne ne le voyait.
//
// PIPELINE REEL, comme visual-messages-telegram : le connecteur consomme de
// vraies enveloppes du bus et emet chat.outbound/.update par le MEME chemin
// que la production (emit -> write). Aucun evenement fabrique, aucune bulle
// injectee dans le front.
//
// DETERMINISME : les bulles sortantes portent formatRelative(at), donc une
// horloge. On la MASQUE a la capture plutot que de relacher le seuil (lecon du
// 02/08 : une capture embarquant l'heure courante est rouge a la minute
// suivante ; masquer l'element, ne pas tolerer le diff).
//
// FALSIFICATION : ROSTER_SABOTAGE=media-sortant-invisible coupe l'emission ->
// les trois bulles disparaissent et la capture rougit. Le vecteur a sec
// sidecar/test-media-sortant-fil.mjs porte la preuve fonctionnelle.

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
const CHILD = path.join(RACINE, "sidecar/test/spy-child.mjs");
const TOKEN = "123456:TEST-TOKEN-FACTICE-ROSTER";
const CHAT = 111;

let pont = null;
let WS = null;
let FICHIER = null;

test.beforeAll(async () => {
  WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-media-out-"));
  fs.writeFileSync(
    path.join(WS, "mock-state.json"),
    JSON.stringify({ updates: [], calls: [], sent: [], reactions: [] }) + "\n"
  );
  // Fichier REEL a envoyer : taille figee -> chip deterministe.
  FICHIER = path.join(WS, "rapport-septembre.pdf");
  fs.writeFileSync(FICHIER, Buffer.alloc(4096, 0x41));
  pont = await demarrerPontDeTest({
    workspace: WS,
    portForce: Number(process.env.VITE_BRIDGE_PORT) || null,
    env: {
      ROSTER_TG_TRANSPORT: MOCK,
      ROSTER_TG_FILE_TRANSPORT: FILE_MOCK,
      ROSTER_TG_MOCK_STATE: path.join(WS, "mock-state.json"),
      ROSTER_POLL_INTERVAL_MS: "200",
      ROSTER_CHILD_PATH: CHILD,
    },
  });
});

test.afterAll(() => {
  pont?.arreter();
  if (WS) fs.rmSync(WS, { recursive: true, force: true });
});

test("medias sortants : document envoye, et envoi refuse (echec visible)", async ({ page }) => {
  const erreursConsole = [];
  page.on("console", (m) => m.type() === "error" && erreursConsole.push(m.text()));
  page.on("pageerror", (e) => erreursConsole.push(String(e)));

  await pont.rpc("agent.create", { slug: "jarvis", name: "Jarvis" });
  await pont.rpc("channel.create", { name: "test", agent: "jarvis", token: TOKEN });
  await pont.rpc("channel.start", { connector: "test" });
  await pont.rpc("channel.pairing.approve", { connector: "test", chat_id: CHAT });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForFunction(appMontee, { timeout: 30_000 });
  await ouvrirAgent(page, "Jarvis");
  await page.click("button:has-text('Reprendre Jarvis')");
  await page.waitForFunction(
    () => {
      const t = document.querySelector("main textarea");
      return t && !t.disabled;
    },
    { timeout: 30_000 }
  );

  // ENVOI QUI ABOUTIT : le connecteur resout le fichier et l'envoie par le
  // transport mocke -> bulle "sent", chip nom + taille.
  await pont.rpc("bus.publish", {
    from: "jarvis",
    to: "tg:test",
    type: "info",
    payload: { chat_id: CHAT, text: "Le rapport demande.", document: { path: FICHIER } },
  });

  // ENVOI QUI ECHOUE : fichier introuvable -> bulle "error" portant SA raison.
  // C'est la moitie du lot qui compte le plus : sans elle, un refus resterait
  // invisible a l'ecran comme il l'etait avant.
  await pont.rpc("bus.publish", {
    from: "jarvis",
    to: "tg:test",
    type: "info",
    payload: { chat_id: CHAT, text: "Celui-ci n'existe pas.", document: { path: path.join(WS, "absent.pdf") } },
  });

  // On attend les DEUX issues, pas un delai : une capture prise pendant que les
  // bulles sont encore en attente figerait un etat transitoire.
  await page.waitForFunction(
    () => document.querySelectorAll('[data-role="agent"][data-sortant="1"] [data-etat]').length >= 2,
    { timeout: 30_000 }
  );
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('[data-role="agent"][data-sortant="1"] [data-etat]')].every(
        (e) => e.getAttribute("data-etat") !== "pending"
      ),
    { timeout: 30_000 }
  );

  // Horloge masquee (voir en-tete) : on fige le rendu, pas l'instant.
  await page.addStyleTag({
    content: '[data-role="agent"] .rk-libelle-fin:nth-child(2) { visibility: hidden; }',
  });

  await settle(page);
  await expect(page.locator("main")).toHaveScreenshot("media-sortant.png");
  expect(erreursConsole, `erreurs console : ${erreursConsole.join(" | ")}`).toHaveLength(0);
});
