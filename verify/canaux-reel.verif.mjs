// Vecteur CANAUX EN REEL - la recette que le lot canaux attendait.
//
// Registre (22/07) : "l'appairage d'une vraie conversation et l'ajout d'un
// approbateur restent en attente de recette avec un bot reel". Ce vecteur
// est cette recette : bot @RosterExerciceBot, vraie API Telegram, une vraie
// conversation humaine dans la file. Chaque geste part de l'ECRAN, et l'etat
// est lu derriere chaque geste sur le DISQUE du moteur.
//
// JETON : lu depuis ~/.roster-secrets/telegram-test-bot.token (ou
// ROSTER_JETON_EXERCICE), tape dans le champ masque, JAMAIS affiche, jamais
// en capture, et sa non-fuite dans le DOM est verifiee ici meme.
//
// CAPTURES : dans le scratchpad de session, PAS dans le depot -
// l'identifiant du chat de test est une donnee personnelle.
//
// PRECONDITION : une conversation reelle doit exister dans la file du bot
// (un humain a ecrit au bot). Sans elle, le vecteur ECHOUE en le disant -
// il ne simule rien.
//
// Usage : node verify/canaux-reel.verif.mjs
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
} from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";
import { ouvrirReglage } from "./portes.mjs";

const { check, done } = makeCheck();

const FICHIER_JETON =
  process.env.ROSTER_JETON_EXERCICE ??
  path.join(os.homedir(), ".roster-secrets", "telegram-test-bot.token");
if (!fs.existsSync(FICHIER_JETON)) {
  console.error(`jeton d'exercice introuvable : ${FICHIER_JETON}`);
  process.exit(1);
}
const JETON = fs.readFileSync(FICHIER_JETON, "utf8").trim();

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-canaux-reel-"));
const AGENT = "agent-reel";
const CANAL = "exercice-reel";
const DIR_CANAL = path.join(WS, "connectors", "tg-" + CANAL);
const CAPTURES = process.env.CLAUDE_SCRATCHPAD ?? os.tmpdir();
const ID_APPROBATEUR_AJOUTE = "424242";

fs.mkdirSync(path.join(WS, "agents", AGENT), { recursive: true });
fs.writeFileSync(
  path.join(WS, "agents", AGENT, "agent.json"),
  JSON.stringify({ slug: AGENT, name: "Agent Reel", allowed_tools: ["Read"] }, null, 2) + "\n"
);
fs.writeFileSync(path.join(WS, "agents", AGENT, "CLAUDE.md"), "# agent de test\n");

const lireAllow = () => {
  const p = path.join(DIR_CANAL, "allowlist.json");
  if (!fs.existsSync(p)) return { chats: {}, pending: {}, approvers: [] };
  return JSON.parse(fs.readFileSync(p, "utf8"));
};

/** Attente BORNEE d'une condition sur le disque. Rend true/false. */
async function attendreDisque(pred, ms, page) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (pred()) return true;
    await page.waitForTimeout(500);
  }
  return pred();
}

try {
  execSync("fuser -k 8790/tcp 2>/dev/null");
} catch {
  /* port libre */
}
const bridge = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
  stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, ROSTER_WORKSPACE: WS },
});

let srv = null;
let s = null;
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

  srv = await startPreview({
    command: "./node_modules/.bin/vite --port {port} --strictPort",
  });
  s = await launchPage({ device: "desktop" });
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);

  const ouvrirPanneau = async () => {
    await ouvrirReglage(s.page, "canaux");
    await s.page.waitForFunction(
      () => document.body.innerText.toLowerCase().includes("canaux existants"),
      { timeout: 10_000 }
    );
    await settle(s.page, { extraMs: 400 });
  };
  const fermerPanneau = async () => {
    await s.page.click("button[aria-label='Fermer']");
    await s.page.waitForFunction(
      () => !document.body.innerText.toLowerCase().includes("canaux existants"),
      { timeout: 5_000 }
    );
  };

  // ---------- B1 : creation avec le VRAI jeton, depuis l'ecran ----------
  // Le mot "canaux" n'apparait plus avant d'avoir ouvert l'onglet Reglages
  // (refonte du 26/07) : `ouvrirPanneau` porte l'attente.
  await ouvrirPanneau();
  await s.page.fill("input[aria-label='Nom du canal']", CANAL);
  await s.page.selectOption("select[aria-label='Agent joint par ce canal']", AGENT);
  await s.page.fill("input[aria-label='Jeton du bot']", JETON);
  await s.page.click("button:has-text(\"Créer le canal\")");
  const cree = await attendreDisque(
    () => fs.existsSync(path.join(DIR_CANAL, "connector.json")),
    15_000,
    s.page
  );
  check(cree, "B1: le canal existe sur le disque apres le geste de creation");
  const cfg = cree
    ? JSON.parse(fs.readFileSync(path.join(DIR_CANAL, "connector.json"), "utf8"))
    : {};
  check(cfg.agent === AGENT, "B1: rattache a l'agent choisi");
  check(
    !JSON.stringify(cfg).includes(JETON),
    "B1: connector.json ne porte que l'empreinte, jamais le jeton"
  );
  const modeJeton = cree ? fs.statSync(path.join(DIR_CANAL, "token")).mode & 0o777 : 0;
  check(modeJeton === 0o600, `B1: le fichier jeton est en 600 (recu ${modeJeton.toString(8)})`);
  const dom1 = await s.page.content();
  check(!dom1.includes(JETON), "B1: le VRAI jeton ne fuit nulle part dans le DOM");

  // ---------- B2 : demarrage reel - le poll voit la conversation HUMAINE ----------
  await s.page.click("button:has-text('Démarrer le canal')");
  const enAttente = await attendreDisque(
    () => Object.keys(lireAllow().pending ?? {}).length > 0,
    60_000,
    s.page
  );
  check(
    enAttente,
    "B2: la conversation reelle arrive en attente d'appairage sur le disque (vraie API)"
  );
  const chatId = Object.keys(lireAllow().pending ?? {})[0] ?? null;
  const userId = chatId ? (lireAllow().pending[chatId]?.user_id ?? null) : null;
  check(Boolean(chatId), `B2: le chat en attente est identifie`);

  // L'ecran relit a l'ouverture du panneau : on le rouvre, la demande DOIT
  // s'y montrer avec son geste Approuver. C'etait impossible avant le fix de
  // contrat (le panneau lisait un tableau en_attente qui n'a jamais existe).
  await fermerPanneau();
  await ouvrirPanneau();
  const ecranAttente = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    chatId !== null && ecranAttente.includes(`chat ${chatId}`.toLowerCase()),
    "B2: la conversation en attente est VISIBLE a l'ecran avec son geste"
  );

  // ---------- B3 : approbation de l'appairage, a la souris ----------
  await s.page.click("button:text-is('Approuver')");
  const appaire = await attendreDisque(
    () => chatId !== null && Boolean(lireAllow().chats?.[chatId]),
    15_000,
    s.page
  );
  check(appaire, "B3: apres le geste, le chat est appaire sur le DISQUE");
  check(
    Object.keys(lireAllow().pending ?? {}).length === 0,
    "B3: et il ne reste rien en attente"
  );
  check(
    userId !== null && (lireAllow().approvers ?? []).includes(userId),
    "B3: le premier appaire devient approbateur (proprietaire)"
  );
  await settle(s.page, { extraMs: 400 });
  const ecranApres = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    /1 conversation\(s\) déjà approuvée\(s\)/i.test(ecranApres),
    "B3: l'ecran compte la conversation approuvee"
  );

  // ---------- B4 : ajout d'un approbateur, a la souris ----------
  await s.page.fill("input[aria-label=\"Identifiant de l'approbateur\"]", ID_APPROBATEUR_AJOUTE);
  await s.page.click("button:text-is('Ajouter')");
  const ajoute = await attendreDisque(
    () => (lireAllow().approvers ?? []).map(String).includes(ID_APPROBATEUR_AJOUTE),
    15_000,
    s.page
  );
  check(ajoute, "B4: l'approbateur ajoute est ecrit sur le DISQUE");
  await settle(s.page, { extraMs: 400 });
  const ecranApprobateurs = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    ecranApprobateurs.includes(String(ID_APPROBATEUR_AJOUTE).toLowerCase()),
    "B4: et il est VISIBLE dans la liste a l'ecran"
  );
  await s.page.screenshot({ path: path.join(CAPTURES, "canaux-reel-approbateurs.png") });

  // ---------- B5 : arret, depuis l'ecran ----------
  await s.page.click("button:text-is('Arrêter')");
  await settle(s.page, { extraMs: 600 });
  const ecranArret = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    ecranArret.includes("créé, non démarré"),
    "B5: apres l'arret, l'ecran montre l'etat redevenu non demarre"
  );
  check(
    Boolean(chatId) && Boolean(lireAllow().chats?.[chatId]),
    "B5: l'arret ne detruit RIEN : l'appairage reste sur le disque"
  );

  // ---------- B6 : relance - l'etat persiste a travers stop/start ----------
  await s.page.click(`button:has-text('tg:${CANAL}')`);
  await s.page.click("button:text-is('Démarrer le canal')");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("conversations en attente"),
    { timeout: 15_000 }
  );
  await settle(s.page, { extraMs: 600 });
  const ecranRelance = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    /1 conversation\(s\) déjà approuvée\(s\)/i.test(ecranRelance),
    "B6: apres relance, la conversation appairee est toujours la (pas re-demandee)"
  );
  check(
    ecranRelance.includes(String(ID_APPROBATEUR_AJOUTE).toLowerCase()),
    "B6: et les approbateurs ont survecu au cycle arret/relance"
  );
  check(
    Object.keys(lireAllow().pending ?? {}).length === 0,
    "B6: la relance ne re-cree pas de demande d'appairage (offset persiste)"
  );

  check(s.consoleErrors.length === 0, `B7: 0 erreur console (${s.consoleErrors.join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srv) srv.stop();
  bridge.kill();
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
