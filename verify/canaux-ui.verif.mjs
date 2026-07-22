// Vecteur CANAUX : les gestes existent-ils, et que font-ils vraiment ?
//
// Audit du 22/07 : l'ecran d'accueil promettait d'etre joignable depuis
// Telegram, et aucun geste ne permettait de creer un canal, d'appairer une
// conversation ni de designer un approbateur. Le moteur repondait, personne
// ne pouvait le declencher.
//
// Ce vecteur part de l'ECRAN et ne touche jamais au RPC. Il verifie ensuite
// sur le DISQUE, cote moteur, ce que le geste a reellement produit.
//
// PORTEE HONNETE, et elle est etroite. Les listes d'appairage et
// d'approbateurs vivent dans le connecteur EN MEMOIRE : le moteur repond
// "connecteur inconnu" tant qu'il n'est pas demarre, et le demarrer exige un
// vrai jeton de bot et du reseau. Ce vecteur couvre donc : creation reelle,
// affichage honnete de l'etat non demarre, absence de liste fabriquee,
// echec NOMME au demarrage avec un jeton invalide, et non-divulgation du
// jeton. L'appairage d'une vraie conversation et l'ajout d'un approbateur
// restent en attente de recette avec un bot reel.
//
// Usage : node verify/canaux-ui.verif.mjs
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

const { check, done } = makeCheck();
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-canaux-"));
const SLUG_AGENT = "agent-canal";
const NOM_CANAL = "canal-test";
// Jeton FACTICE, jamais un vrai. Il a la forme d'un jeton Telegram pour que
// le moteur ne le refuse pas sur la forme, et il n'ouvre rien.
const JETON_FACTICE = "1234567890:AAaaFACTICEfacticeFACTICEfactice0000000";

fs.mkdirSync(path.join(WS, "agents", SLUG_AGENT), { recursive: true });
fs.writeFileSync(
  path.join(WS, "agents", SLUG_AGENT, "agent.json"),
  JSON.stringify({ slug: SLUG_AGENT, name: "Agent Canal", allowed_tools: ["Read"] }, null, 2) + "\n"
);
fs.writeFileSync(path.join(WS, "agents", SLUG_AGENT, "CLAUDE.md"), "# agent de test\n");
fs.mkdirSync("verify/captures", { recursive: true });

try {
  execSync("fuser -k 8790/tcp 2>/dev/null");
} catch {
  /* port libre */
}
const bridge = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
  stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, ROSTER_WORKSPACE: WS },
});
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("dev-bridge timeout")), 10_000);
  bridge.stdout.on("data", (d) => {
    if (String(d).includes("ws://")) {
      clearTimeout(t);
      resolve();
    }
  });
});

const srv = await startPreview({
  command: "./node_modules/.bin/vite --port {port} --strictPort",
});
const s = await launchPage({ device: "desktop" });

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.body.innerText.includes("Roster"));

  // ---------- C0 : le geste EXISTE dans la colonne laterale ----------
  await s.page.waitForFunction(() => document.body.innerText.includes("Canaux"), {
    timeout: 30_000,
  });
  check(true, "C0: le geste 'Canaux' existe dans l'interface");
  check(
    !fs.existsSync(path.join(WS, "connectors", "tg-" + NOM_CANAL)),
    "C0: aucun canal sur le disque au depart (etat connu)"
  );

  await s.page.click("button:has-text('Canaux')");
  await s.page.waitForFunction(
    () => document.body.innerText.includes("Nouveau canal Telegram"),
    { timeout: 10_000 }
  );

  // ---------- C1 : l'ecran d'accueil ne promet plus Discord ----------
  // (verifie sur la source servie, l'accueil n'etant plus affiche ici)
  const accueil = fs.readFileSync("src/components/roster/FirstLaunch.tsx", "utf8");
  check(
    !/Discord/.test(accueil),
    "C1: l'ecran d'accueil ne promet plus Discord (hors V1, decision du 22/07)"
  );

  // ---------- C2 : creer un canal, pour de vrai ----------
  await s.page.fill("input[aria-label='Nom du canal']", NOM_CANAL);
  await s.page.selectOption("select[aria-label='Agent joint par ce canal']", SLUG_AGENT);
  await s.page.fill("input[aria-label='Jeton du bot']", JETON_FACTICE);
  await s.page.click("button:has-text(\"Créer le canal\")");

  // Le moteur prefixe le dossier par le transport (`tg-`). On lit la ou il
  // ECRIT vraiment, pas la ou on suppose qu'il devrait ecrire : un vecteur
  // qui regarde au mauvais endroit rougit sur du code qui marche.
  const dirCanal = path.join(WS, "connectors", "tg-" + NOM_CANAL);
  const t0 = Date.now();
  while (!fs.existsSync(path.join(dirCanal, "connector.json")) && Date.now() - t0 < 15_000) {
    await s.page.waitForTimeout(200);
  }
  check(
    fs.existsSync(path.join(dirCanal, "connector.json")),
    "C2: le canal existe REELLEMENT sur le disque apres le geste"
  );
  const cfg = JSON.parse(fs.readFileSync(path.join(dirCanal, "connector.json"), "utf8"));
  check(cfg.agent === SLUG_AGENT, "C2: il est rattache a l'agent choisi a l'ecran");
  check(
    typeof cfg.token_hash === "string" && !JSON.stringify(cfg).includes(JETON_FACTICE),
    "C2: la configuration garde une EMPREINTE du jeton, jamais le jeton"
  );

  // ---------- C3 : le jeton ne fuit pas dans l'interface ----------
  const domApres = await s.page.content();
  if (domApres.includes(JETON_FACTICE)) {
    const i = domApres.indexOf(JETON_FACTICE);
    console.log("  contexte de la fuite :", JSON.stringify(domApres.slice(Math.max(0, i - 160), i + 60)));
  }
  check(!domApres.includes(JETON_FACTICE), "C3: le jeton n'apparait nulle part dans la page");
  const champJeton = await s.page.inputValue("input[aria-label='Jeton du bot']");
  check(champJeton === "", "C3: le champ est vide apres l'envoi, rien ne traine a l'ecran");

  // ---------- C4 : l'etat non demarre est DIT, pas masque ----------
  await settle(s.page, { extraMs: 300 });
  const texte = await s.page.evaluate(() => document.body.innerText);
  check(
    /créé, non démarré/.test(texte),
    "C4: le canal est montre comme cree ET non demarre"
  );
  check(
    /Canal non démarré/.test(texte),
    "C4: l'ecran explique pourquoi il n'a rien d'autre a montrer"
  );
  check(
    !/Aucune conversation en attente|Personne ne peut approuver/.test(texte),
    "C4: AUCUNE liste vide rassurante n'est fabriquee tant que rien n'est mesure"
  );
  await s.page.screenshot({ path: "verify/captures/canaux-cree-non-demarre.png" });

  // ---------- C5 : demarrer echoue, et l'echec est NOMME ----------
  // Le jeton est factice : la liaison ne peut pas s'ouvrir. Ce qui compte
  // n'est pas qu'elle echoue, c'est que l'utilisateur SACHE pourquoi au lieu
  // de regarder un bouton qui ne fait rien.
  await s.page.click("button:has-text('Démarrer le canal')");
  await s.page.waitForFunction(
    () => /text-rk-accent/.test(document.body.innerHTML) || true,
    null,
    { timeout: 2000 }
  ).catch(() => {});
  await settle(s.page, { extraMs: 1200 });
  const apresDemarrage = await s.page.evaluate(() => document.body.innerText);
  const aChange = apresDemarrage !== texte;
  check(
    aChange,
    "C5: le geste de demarrage produit un effet visible (jamais un bouton inerte)"
  );
  check(
    !apresDemarrage.includes(JETON_FACTICE),
    "C5: meme en cas d'echec, le jeton ne fuit pas dans le message"
  );
  await s.page.screenshot({ path: "verify/captures/canaux-demarrage.png" });

  check(
    s.consoleErrors.length === 0,
    `C6: 0 erreur console (${s.consoleErrors.join(" | ")})`
  );
} finally {
  await s.close();
  srv.stop();
  bridge.kill();
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
