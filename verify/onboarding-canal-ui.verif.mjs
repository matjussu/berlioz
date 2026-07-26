// Vecteur ONBOARDING CANAL - le parcours qui tient la promesse de l'accueil.
//
// Wizard lineaire 3 etapes (jeton, appairage, approbateur), canal vivant a
// la fin. API Telegram MOCKEE (la recette au vrai bot suit l'arbitrage du
// soir) : le mock sert un message entrant et repond getMe, la boucle REELLE
// du canal fait le reste.
//
// LES DEUX PREUVES DURES :
// - l'interrupteur d'arret du recap arrete VRAIMENT (le poll se fige) ;
// - l'ABANDON en cours de parcours n'abandonne pas un poller fantome : le
//   canal demarre par le wizard est arrete, sa config reste visible.
// Sous ROSTER_SABOTAGE=wizard-etat-fantome (stop de facade), ces controles
// rougissent - c'est leur falsification.
//
// Usage : node verify/onboarding-canal-ui.verif.mjs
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
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-onboarding-"));
const AGENT = "agent-canal";
const MOCK_STATE = path.join(WS, "tg-mock-state.json");
const JETON_FACTICE = "1234567890:AAaaFACTICEfacticeFACTICEfactice0000000";
const CHAT = 5151;

const CAPTURES = process.env.ROSTER_SABOTAGE
  ? fs.mkdtempSync(path.join(os.tmpdir(), "roster-onboarding-captures-sabotage-"))
  : "verify/captures";
fs.mkdirSync(CAPTURES, { recursive: true });

fs.mkdirSync(path.join(WS, "agents", AGENT), { recursive: true });
fs.writeFileSync(
  path.join(WS, "agents", AGENT, "agent.json"),
  JSON.stringify({ slug: AGENT, name: "Agent Canal", allowed_tools: ["Read"] }, null, 2) + "\n"
);
fs.writeFileSync(path.join(WS, "agents", AGENT, "CLAUDE.md"), "# agent de test\n");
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
            from: { id: CHAT, first_name: "Testeur" },
            text: "premier message au bot",
          },
        },
      ],
      calls: [],
    },
    null,
    2
  ) + "\n"
);

const lireMock = () => JSON.parse(fs.readFileSync(MOCK_STATE, "utf8"));
const polls = () => lireMock().calls.filter((c) => c.method === "getUpdates").length;
const lireAllow = (slug) => {
  const p = path.join(WS, "connectors", `tg-${slug}`, "allowlist.json");
  if (!fs.existsSync(p)) return { chats: {}, pending: {}, approvers: [] };
  return JSON.parse(fs.readFileSync(p, "utf8"));
};

/** Le poll est-il FIGE ? Deux releves espacés, comptage identique exige. */
async function pollFige(page, ms = 3500) {
  const avant = polls();
  await page.waitForTimeout(ms);
  return polls() === avant;
}

try {
  execSync("fuser -k 8790/tcp 2>/dev/null");
} catch {
  /* port libre */
}
const bridge = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
  stdio: ["ignore", "pipe", "inherit"],
  env: {
    ...process.env,
    ROSTER_WORKSPACE: WS,
    ROSTER_TG_TRANSPORT: path.resolve("sidecar/test/telegram-mock.mjs"),
    ROSTER_TG_MOCK_STATE: MOCK_STATE,
  },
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

  // ---------- W0 : la promesse de l'accueil porte son chemin ----------
  // (verifie sur la source, l'accueil ne s'affiche pas avec un agent seme -
  // meme pattern que C1 pour Discord)
  const accueil = fs.readFileSync("src/components/roster/FirstLaunch.tsx", "utf8");
  check(
    accueil.includes("onCanalWizard") && accueil.includes("joint depuis Telegram"),
    "W0: la promesse de l'accueil declenche l'assistant (plus une phrase sans chemin)"
  );

  srv = await startPreview({
    command: "./node_modules/.bin/vite --port {port} --strictPort",
  });
  s = await launchPage({ device: "desktop" });
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);

  // ---------- W1 : relançable depuis le panneau canaux ----------
  // L'attente sur le mot "canaux" a saute : la porte est dans l'onglet
  // Reglages depuis le 26/07, le mot n'apparait donc qu'apres l'ouverture.
  // `ouvrirReglage` attend deja la surface Reglages puis la surface visee.
  await ouvrirReglage(s.page, "canaux");
  await s.page.click("button:text-is('Assistant pas à pas')");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("le jeton de votre bot"),
    { timeout: 10_000 }
  );
  const etape1 = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(etape1.includes("botfather"), "W1: l'etape 1 guide vers BotFather");

  // ---------- W2 : jeton -> canal cree ET demarre, bot NOMME par mesure ----------
  await s.page.fill("input[aria-label='Nom du canal']", "canal-wizard");
  await s.page.fill("input[aria-label='Jeton du bot']", JETON_FACTICE);
  await s.page.click("button:has-text('Créer et démarrer le canal')");
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("appairage"), {
    timeout: 15_000,
  });
  check(
    fs.existsSync(path.join(WS, "connectors", "tg-canal-wizard", "connector.json")),
    "W2: le canal existe sur le disque"
  );
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("@roster_test_bot"),
    { timeout: 10_000 }
  );
  check(true, "W2: le nom du bot est MESURE et affiche (channel.info -> getMe)");
  const dom = await s.page.content();
  check(
    !dom.includes(JETON_FACTICE) && !dom.includes(JETON_FACTICE.slice(11, 30)),
    "W2: aucun fragment du jeton ne fuit dans le DOM (channel.info compris)"
  );

  // ---------- W3 : la conversation entrante arrive et s'approuve ----------
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("chat 5151"), {
    timeout: 20_000,
  });
  check(true, "W3: la conversation entrante est VISIBLE (boucle reelle + relecture)");
  await s.page.click("button:text-is('Approuver')");
  const t0 = Date.now();
  while (!lireAllow("canal-wizard").chats?.[String(CHAT)] && Date.now() - t0 < 15_000) {
    await s.page.waitForTimeout(200);
  }
  check(
    Boolean(lireAllow("canal-wizard").chats?.[String(CHAT)]),
    "W3: l'appairage approuve est sur le DISQUE"
  );
  await s.page.click("button:text-is('Continuer')");

  // ---------- W4 : approbateurs, puis recap a l'etat MESURE ----------
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("approbateurs"), {
    timeout: 10_000,
  });
  const etape3 = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(etape3.includes(String(CHAT)), "W4: le premier appaire est deja approbateur (montre)");
  await s.page.fill('input[aria-label="Identifiant de l\'approbateur supplémentaire"]', "424243");
  await s.page.click("button:text-is('Ajouter')");
  const t1 = Date.now();
  while (
    !(lireAllow("canal-wizard").approvers ?? []).map(String).includes("424243") &&
    Date.now() - t1 < 15_000
  ) {
    await s.page.waitForTimeout(200);
  }
  check(
    (lireAllow("canal-wizard").approvers ?? []).map(String).includes("424243"),
    "W4: l'approbateur ajoute est sur le DISQUE"
  );
  await s.page.click("button:text-is('Terminer')");
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("canal vivant"), {
    timeout: 10_000,
  });
  await settle(s.page, { extraMs: 300 });
  const recap = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    /Démarré · 1 conversation\(s\) appairée\(s\) · 2 approbateur\(s\)/i.test(recap),
    "W4: le recap est un etat MESURE (demarre, 1 conversation, 2 approbateurs)"
  );
  check(recap.includes("arrêter le canal"), "W4: l'interrupteur d'arret est BIEN VISIBLE");
  await s.page.screenshot({ path: path.join(CAPTURES, "onboarding-recap.png") });

  // ---------- W5 : l'interrupteur arrete VRAIMENT ----------
  await s.page.click("button:text-is('Arrêter le canal')");
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("le canal est arrêté"), {
    timeout: 10_000,
  });
  check(await pollFige(s.page), "W5: apres l'interrupteur, le poll est FIGE (arret reel)");
  await s.page.click("button:text-is('Fermer')");

  // ---------- W6 : ABANDON sans etat fantome ----------
  await ouvrirReglage(s.page, "canaux");
  await s.page.click("button:text-is('Assistant pas à pas')");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("le jeton de votre bot"),
    { timeout: 10_000 }
  );
  await s.page.fill("input[aria-label='Nom du canal']", "canal-abandon");
  await s.page.fill("input[aria-label='Jeton du bot']", JETON_FACTICE);
  await s.page.click("button:has-text('Créer et démarrer le canal')");
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("appairage"), {
    timeout: 15_000,
  });
  // On QUITTE en pleine etape 2. Le canal demarre par le wizard doit etre
  // arrete - jamais un poller qui tourne sans parcours confirme.
  await s.page.click("button[aria-label=\"Fermer l'assistant\"]");
  // Attente sur CONDITION, pas un sleep fixe : le stop part en arriere-plan,
  // on attend que le compteur de polls se STABILISE (deux releves egaux)
  // avant d'exiger le gel - borne a 12 s, un stop qui n'agit jamais rougit.
  {
    const t = Date.now();
    let stable = false;
    while (Date.now() - t < 12_000) {
      const a = polls();
      await s.page.waitForTimeout(1200);
      if (polls() === a) {
        stable = true;
        break;
      }
    }
    check(stable, "W6: apres l'abandon, le compteur de polls se stabilise (le stop a agi)");
  }
  check(await pollFige(s.page), "W6: ABANDON -> le poll est FIGE, aucun poller fantome");
  check(
    fs.existsSync(path.join(WS, "connectors", "tg-canal-abandon", "connector.json")),
    "W6: la config abandonnee RESTE sur le disque (visible 'cree, non demarre', pas invisible)"
  );

  check(s.consoleErrors.length === 0, `W7: 0 erreur console (${s.consoleErrors.join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srv) srv.stop();
  bridge.kill();
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
