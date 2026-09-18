// VECTEUR UI : la section "Connecteurs claude.ai" des reglages d'un agent (2.12
// UI, ordre 1110). Prouve par l'ecran : la liste des connecteurs de l'agent avec
// leur statut REEL, l'etat CHARGEMENT distinct de l'absence, et l'ajout/retrait.
//
// Toutes les assertions portent sur [data-surface="connecteurs-agent"], jamais
// sur l'ecran entier (5e famille : un selecteur plus large que la propriete
// accuse le produit d'une faute qui n'existe pas).
//
// Pont de test ISOLE sur un port libre, jamais 8790 (helper pont-de-test).
// Usage : node verify/connecteurs-agent-ui.verif.mjs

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
import { ouvrirAgent, deplierCartesProvider, etatCartesProvider, ongletReglagesAgent } from "./portes.mjs";

const { check, done } = makeCheck();
const OUT = "verify/captures";
fs.mkdirSync(OUT, { recursive: true });

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "connecteurs-ui-"));
// Decor : un agent nomme "claudette" (dans le registre -> attribue = [vercel]).
// L'agent doit juste EXISTER ; sa donnee de connecteurs vient du registre reel,
// pas d'une invention du vecteur.
const SLUG = "claudette";
fs.mkdirSync(path.join(WS, "agents", SLUG), { recursive: true });
fs.writeFileSync(
  path.join(WS, "agents", SLUG, "agent.json"),
  JSON.stringify({ slug: SLUG, name: SLUG, allowed_tools: ["Read"] }, null, 2) + "\n"
);
fs.writeFileSync(path.join(WS, "agents", SLUG, "CLAUDE.md"), "# claudette\n");

const pont = await demarrerPontDeTest({ workspace: WS });
let srv = null;
let s = null;
try {
  srv = await startPreview({ command: pont.viteCommand() });
  s = await launchPage({ device: "desktop" });
  await s.page.setViewportSize({ width: 1440, height: 980 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);

  // Ouvrir les reglages de l'agent.
  await ouvrirAgent(s.page, SLUG);
  await s.page.click(`button[aria-label='Réglages de ${SLUG}']`);
  await ongletReglagesAgent(s.page, "moteur"); // capacites fusionne dans Moteur (ordre 2onglets)
  await s.page.waitForFunction(
    () => document.querySelector('[data-surface="connecteurs-agent"]') !== null,
    { timeout: 20_000 }
  );

  // ---------- C0 : le groupement par marque, et son etat A L'ARRIVEE ----------
  // Regle du 09/09 : replie par defaut, SAUF le groupe qui porte un item
  // attribue a cet agent. claudette a vercel, et rien d'autre : la carte Vercel
  // doit etre la seule ouverte. C'est une propriete de l'ETAT INITIAL, elle se
  // mesure donc AVANT tout depli - apres, il n'y a plus rien a constater.
  await s.page
    .locator('[data-surface="connecteurs-agent"] [data-carte-provider]')
    .first()
    .waitFor({ timeout: 20_000 });
  const cartes = await etatCartesProvider(s.page, "connecteurs-agent");
  const ouvertes = cartes.filter((c) => c.ouvert).map((c) => c.provider);
  check(
    cartes.length >= 3,
    `C0: les connecteurs sont groupes par marque (${cartes.length} cartes : ${cartes.map((c) => c.provider).join(", ")})`
  );
  check(
    JSON.stringify(ouvertes) === JSON.stringify(["vercel"]),
    `C0: seule la carte portant un connecteur attribue est ouverte a l'arrivee (ouvertes: ${JSON.stringify(ouvertes)})`
  );
  check(
    cartes.every((c) => (c.actifs > 0) === c.ouvert),
    "C0: aucune carte ouverte sans attribution, aucune carte attribuee repliee"
  );
  // Capture de l'etat REPLIE : c'est ce que Matteo verra en ouvrant le panneau.
  await settle(s.page, { extraMs: 200 });
  await s.page
    .locator('[data-surface="connecteurs-agent"]')
    .screenshot({ path: path.join(OUT, "connecteurs-groupes-replies.png") });

  // ---------- C1 : la section liste les connecteurs du catalogue ----------
  // On deplie : ce que l'agent n'a PAS est derriere un depli depuis le 09/09.
  // Le geste est celui de l'utilisateur qui veut ajouter un connecteur.
  const nbDeplies = await deplierCartesProvider(s.page, "connecteurs-agent");
  check(nbDeplies >= 2, `C1: les cartes repliees s'ouvrent au clic (${nbDeplies} ouvertes)`);
  await s.page
    .locator('[data-surface="connecteurs-agent"] [data-connecteur]')
    .first()
    .waitFor({ timeout: 20_000 });
  const ids = await s.page.$$eval('[data-surface="connecteurs-agent"] [data-connecteur]', (els) =>
    els.map((e) => e.getAttribute("data-connecteur"))
  );
  check(ids.includes("vercel") && ids.length >= 5, `C1: le catalogue est liste (recu ${JSON.stringify(ids)})`);

  // ---------- C2 : SES connecteurs sont marques, PAS ceux des autres ----------
  const attrVercel = await s.page.getAttribute('[data-connecteur="vercel"]', "data-attribue");
  const attrGmail = await s.page.getAttribute('[data-connecteur="gmail"]', "data-attribue");
  check(attrVercel === "oui", `C2: Vercel est attribue a claudette (${attrVercel})`);
  check(attrGmail === "non", `C2: Gmail n'est PAS attribue a claudette (${attrGmail}) - pas de connecteur des autres`);

  // ---------- C3 : CHARGEMENT != ABSENCE (l'exigence dure) ----------
  // Au premier rendu, le statut chauffe (cold-start). On capture cet etat et on
  // exige qu'il ne dise JAMAIS "non connecte"/"aucun".
  const statutInitial = await s.page.getAttribute('[data-connecteur="vercel"] [data-statut]', "data-statut");
  await settle(s.page, { extraMs: 300 });
  await s.page.locator('[data-surface="connecteurs-agent"]').screenshot({ path: path.join(OUT, "connecteurs-chargement.png") });
  const texteChauffe = (await s.page.innerText('[data-surface="connecteurs-agent"]')).toLowerCase();
  check(
    statutInitial === "chargement",
    `C3: au 1er rendu le statut est en CHARGEMENT, pas un verdict (${statutInitial})`
  );
  check(
    !/aucun connecteur|non connect|déconnect/i.test(texteChauffe),
    "C3: pendant la chauffe, l'ecran ne dit jamais 'aucun'/'non connecte'"
  );

  // ---------- C4 : le statut REEL arrive (connected), pas fige ----------
  const arriveConnecte = await s.page
    .waitForFunction(
      () => document.querySelector('[data-connecteur="vercel"] [data-statut]')?.getAttribute("data-statut") === "connected",
      { timeout: 60_000 }
    )
    .then(() => true)
    .catch(() => false);
  check(arriveConnecte, "C4: le statut reel de Vercel (connected) arrive apres la chauffe");
  await settle(s.page, { extraMs: 300 });
  await s.page.locator('[data-surface="connecteurs-agent"]').screenshot({ path: path.join(OUT, "connecteurs-charge.png") });

  // ---------- C5 : ajouter un connecteur ecrit et annonce l'effet differe ----------
  await s.page.click('[data-connecteur="gmail"]');
  const gmailAjoute = await s.page
    .waitForFunction(
      () => document.querySelector('[data-connecteur="gmail"]')?.getAttribute("data-attribue") === "oui",
      { timeout: 15_000 }
    )
    .then(() => true)
    .catch(() => false);
  check(gmailAjoute, "C5: cliquer Gmail l'ajoute aux connecteurs de l'agent");
  const texteApres = (await s.page.innerText('[data-surface="connecteurs-agent"]')).toLowerCase();
  check(
    /prochain démarrage|prochain demarrage/i.test(texteApres),
    "C5: l'ajout annonce qu'il prendra effet au prochain demarrage"
  );
  await settle(s.page, { extraMs: 300 });
  await s.page.locator('[data-surface="connecteurs-agent"]').screenshot({ path: path.join(OUT, "connecteurs-apres-ajout.png") });

  // ---------- C6 : retirer le remet hors-liste ----------
  await s.page.click('[data-connecteur="gmail"]');
  const gmailRetire = await s.page
    .waitForFunction(
      () => document.querySelector('[data-connecteur="gmail"]')?.getAttribute("data-attribue") === "non",
      { timeout: 15_000 }
    )
    .then(() => true)
    .catch(() => false);
  check(gmailRetire, "C6: recliquer Gmail le retire (retour hors-liste)");

  check(s.consoleErrors.length === 0, `C7: 0 erreur console (${s.consoleErrors.join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srv) srv.stop();
  pont.arreter();
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
