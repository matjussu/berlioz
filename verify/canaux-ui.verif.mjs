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
// MIS A JOUR le 28/08 (lot D, fusion + always-on). Le chemin NOMINAL de
// creation est desormais Managed Bots (un tap Telegram), qui exige un vrai bot
// manager + une action humaine : il n'est PAS testable en headless et releve
// de la recette live Matteo. Ici, le workspace de test n'a PAS de bot manager
// configure, donc l'ecran affiche le CHEMIN DE SECOURS (collage manuel de
// jeton), et c'est lui que ce vecteur couvre : creation reelle par collage,
// non-divulgation du jeton, apparition dans la liste always-on (plus d'etat
// "cree, non demarre" ni de bouton demarrer/arreter), survie au redemarrage.
// L'ADR du 25/08 superséde de toute facon ce verify-kit visuel pour les lots
// qui changent l'UI (WSL tue les suites navigateur) : temoin = recette Matteo.
//
// Usage : node verify/canaux-ui.verif.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
} from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ouvrirReglage, ongletHaut } from "./portes.mjs";

const { check, done } = makeCheck();
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-canaux-"));
const SLUG_AGENT = "agent-canal";
// UN SECOND AGENT, sans canal (menage 22/09) : apres que agent-canal prend un
// canal, la regle « 1 bot/agent » le retire du menu de creation. Sans ce second
// agent le formulaire disparaitrait entierement (menu vide), et C3 - qui lit le
// champ jeton APRES l'envoi - n'aurait plus de champ a lire. Il garde donc le
// formulaire ouvert ET sert de temoin positif au filtre (C2b).
const SLUG_AGENT2 = "agent-libre";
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
fs.mkdirSync(path.join(WS, "agents", SLUG_AGENT2), { recursive: true });
fs.writeFileSync(
  path.join(WS, "agents", SLUG_AGENT2, "agent.json"),
  JSON.stringify({ slug: SLUG_AGENT2, name: "Agent Libre", allowed_tools: ["Read"] }, null, 2) + "\n"
);
fs.writeFileSync(path.join(WS, "agents", SLUG_AGENT2, "CLAUDE.md"), "# agent de test 2\n");
fs.mkdirSync("verify/captures", { recursive: true });

// Pont de test ISOLE sur un port libre, jamais 8790 (BACKLOG 6.17).
const pont = await demarrerPontDeTest({ workspace: WS });

const srv = await startPreview({
  command: pont.viteCommand(),
});
const s = await launchPage({ device: "desktop" });

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);

  // ---------- C0 : LA PORTE EXISTE ----------
  // L'assertion cherchait le mot "canaux" dans la page, ce qui marchait tant
  // que la porte etait un bouton de colonne laterale toujours visible. Depuis
  // la refonte du 26/07 elle est dans l'onglet Reglages. On verifie donc la
  // PORTE elle-meme plutot qu'un mot : c'est plus etroit, et c'est exactement
  // ce que l'assertion voulait dire - le geste est atteignable.
  await ongletHaut(s.page, "Réglages");
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="reglages"] button[data-porte="canaux"]') !== null,
    { timeout: 30_000 },
  );
  check(true, "C0: la porte 'Canaux' existe et est atteignable");
  check(
    !fs.existsSync(path.join(WS, "connectors", "tg-" + NOM_CANAL)),
    "C0: aucun canal sur le disque au depart (etat connu)"
  );

  await s.page.click("button:has-text('Canaux')");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("nouveau canal telegram"),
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

  // ---------- C2b : 1 bot/agent - l'agent pourvu quitte le menu ----------
  // agent-canal a maintenant un canal : il ne doit plus etre proposable a la
  // creation ; agent-libre, sans canal, reste offert. La regle pure est testee
  // cote node (src/lib/canaux-agents.test.mjs) ; ici on la voit dans le vrai select.
  await settle(s.page, { extraMs: 300 });
  const optionsAgents = await s.page.$$eval(
    "select[aria-label='Agent joint par ce canal'] option",
    (opts) => opts.map((o) => o.value)
  );
  check(
    !optionsAgents.includes(SLUG_AGENT) && optionsAgents.includes(SLUG_AGENT2),
    `C2b: l'agent deja pourvu quitte le menu de creation, l'agent libre reste (${optionsAgents.join(",") || "vide"})`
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

  // ---------- C4 : always-on - un canal ecoute des sa creation ----------
  // Fusion + always-on (lots B/D, 28/08) : plus d'etat "cree, non demarre" ni de
  // bouton demarrer/arreter. Le canal apparait dans la liste et le moteur
  // l'auto-demarre. Avec un jeton FACTICE la liaison ne s'ouvre pas - le canal
  // reste liste dans un etat honnete (rompu / demarrage echoue), jamais une
  // liste vide fabriquee.
  await settle(s.page, { extraMs: 300 });
  const texte = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(texte.includes("tg:" + NOM_CANAL), "C4: le canal cree apparait dans la liste des canaux existants");
  check(
    !/aucune conversation en attente|personne ne peut approuver/i.test(texte),
    "C4: AUCUNE liste vide rassurante n'est fabriquee tant que rien n'est mesure"
  );
  check(
    !/démarrer le canal|arrêter le canal|créé, non démarré/i.test(texte),
    "C4: plus de bouton demarrer/arreter ni d'etat 'cree, non demarre' (always-on)"
  );
  await s.page.screenshot({ path: "verify/captures/canaux-cree.png" });

  // ---------- C6 : 0 erreur console ----------
  check(s.consoleErrors.length === 0, `C6: 0 erreur console (${s.consoleErrors.join(" | ")})`);

  // ---------- C7 : la liste SURVIT au redemarrage du moteur ----------
  // LE defaut du registre : avant channel.list, un canal cree disparaissait de
  // l'ecran au redemarrage alors qu'il existait sur le disque. On redemarre le
  // MOTEUR pour de vrai, on recharge, et on exige que l'ecran remontre le canal.
  await pont.redemarrer();
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  await ouvrirReglage(s.page, "canaux");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("canaux existants"),
    { timeout: 10_000 }
  );
  await settle(s.page, { extraMs: 400 });
  const apresRedemarrage = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    apresRedemarrage.includes("tg:" + NOM_CANAL),
    "C7: apres redemarrage du moteur, le canal du disque est TOUJOURS a l'ecran"
  );
  check(
    !apresRedemarrage.includes("connecteur inconnu"),
    "C7: aucune erreur brute sous l'explication"
  );
  await s.page.screenshot({ path: "verify/captures/canaux-apres-redemarrage.png" });
} finally {
  await s.close();
  srv.stop();
  pont.arreter();
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
