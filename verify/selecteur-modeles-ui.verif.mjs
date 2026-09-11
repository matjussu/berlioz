// Vecteur SELECTEUR DE MODELES PAR LA MESURE.
//
// Spec du 22/07 : Fable 5 absent du choix parce que la table de l'ecran
// etait en dur. Le selecteur s'alimente desormais de models.list (mesure
// supportedModels du SDK) ; la table locale ne sert qu'aux libelles.
//
// DEUX PONTS dans ce vecteur :
//   1. nominal - la liste mesuree s'affiche, PARITE exigee entre ce que le
//      moteur mesure et ce que l'ecran propose, choix persiste sur disque ;
//   2. SABOTE (ROSTER_SABOTAGE=selecteur-liste-morte sur le pont seulement,
//      decor volontaire) - l'ecran DIT l'indisponibilite et ne retombe sur
//      AUCUN modele de la table locale. La degradation honnete se mesure,
//      elle ne se suppose pas.
//
// Falsification du vecteur lui-meme : lance ENTIEREMENT sous
// ROSTER_SABOTAGE=selecteur-liste-morte, S1/S2 rougissent (la liste
// mesuree n'existe plus).
//
// Usage : node verify/selecteur-modeles-ui.verif.mjs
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
import { ouvrirAgent, fermer, ongletReglagesAgent } from "./portes.mjs";

const { check, done } = makeCheck();
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "roster-selecteur-"));
const AGENT = "agent-modele";

const CAPTURES = process.env.ROSTER_SABOTAGE
  ? fs.mkdtempSync(path.join(os.tmpdir(), "roster-selecteur-captures-sabotage-"))
  : "verify/captures";
fs.mkdirSync(CAPTURES, { recursive: true });

fs.mkdirSync(path.join(WS, "agents", AGENT), { recursive: true });
fs.writeFileSync(
  path.join(WS, "agents", AGENT, "agent.json"),
  JSON.stringify({ slug: AGENT, name: "Agent Modele", allowed_tools: ["Read"] }, null, 2) + "\n"
);
fs.writeFileSync(path.join(WS, "agents", AGENT, "CLAUDE.md"), "# agent de test\n");

const lireAgent = () =>
  JSON.parse(fs.readFileSync(path.join(WS, "agents", AGENT, "agent.json"), "utf8"));

async function rpcEphemere(method, params) {
  const ws = new WebSocket(`ws://localhost:${pont.port}`);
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
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 90_000);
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

// Pont de test ISOLE sur un port libre, jamais 8790 (BACKLOG 6.17).
let pont = await demarrerPontDeTest({ workspace: WS });
const PORT_PONT = pont.port;
let srv = null;
let s = null;
try {
  // La MESURE de reference, lue au moteur : la parite ecran/mesure se juge
  // contre elle, pas contre une liste attendue codee en dur ici (le vecteur
  // ne doit pas devenir la table figee qu'il combat).
  const mesure = await rpcEphemere("models.list", undefined);
  check(mesure?.mesure === true && mesure.modeles.length > 0, "S0: la mesure moteur rend une liste");

  srv = await startPreview({
    command: pont.viteCommand(),
  });
  s = await launchPage({ device: "desktop" });
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);

  // ---------- S1 : le selecteur affiche LA MESURE (parite exigee) ----------
  await ouvrirAgent(s.page, "Agent Modele");
  await s.page.click("button[aria-label='Réglages de Agent Modele']");
  await ongletReglagesAgent(s.page, "moteur");
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("modèle"), {
    timeout: 15_000,
  });
  // La sonde est en cache moteur (S0 l'a payee) : l'affichage suit vite.
  const affiche = await s.page
    .waitForFunction(() => !document.body.innerText.toLowerCase().includes("mesure des modèles disponibles"), {
      timeout: 30_000,
    })
    .then(() => true)
    .catch(() => false);
  check(affiche, "S1: la mesure aboutit a l'ecran");
  await settle(s.page, { extraMs: 300 });
  const texte = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  const manquants = mesure.modeles.filter(
    (m) => !texte.includes((m.display_name ?? m.id).toLowerCase()) && !texte.includes(m.id.toLowerCase())
  );
  // Parite ancree sur une mesure NON VIDE : une preuve portant sur zero
  // element doit echouer, pas passer (regle des formes degenerees).
  check(
    mesure.modeles.length > 0 && manquants.length === 0,
    `S1: CHAQUE modele mesure est propose a l'ecran (manquants: ${manquants.map((m) => m.id).join(", ") || "aucun"})`
  );
  check(
    texte.includes("fable"),
    "S1: Fable 5 est propose (il etait absent de la table figee - le but du lot)"
  );

  // ---------- S2 : choisir un modele mesure ECRIT le disque ----------
  const fable = mesure.modeles.find((m) => m.id === "claude-fable-5");
  const cible = fable ?? mesure.modeles[0];
  const nomCible = cible.display_name ?? cible.id;
  await s.page.click(`button:has-text('${nomCible}')`);
  const t0 = Date.now();
  while (lireAgent().model !== cible.id && Date.now() - t0 < 15_000) {
    await s.page.waitForTimeout(200);
  }
  check(
    lireAgent().model === cible.id,
    `S2: le choix ecran est PERSISTE dans agent.json (${lireAgent().model})`
  );
  await s.page.screenshot({ path: path.join(CAPTURES, "selecteur-modeles.png") });
  // La fermeture est SCOPEE a la surface : depuis que le panneau agent porte
  // lui aussi un bouton "Fermer", un selecteur global en trouve deux et le
  // clic part sur le mauvais (ou sur aucun). Le savoir vit dans portes.mjs.
  await fermer(s.page, "reglages-agent");

  // ---------- S3 : DEGRADATION HONNETE, mesuree sur un pont SABOTE ----------
  // Le levier est un DECOR ici : on tue la mesure cote moteur et on exige
  // que l'ecran le dise - sans jamais retomber sur la table locale.
  //
  // Ce redemarrage CHANGE l'environnement (il ajoute ROSTER_SABOTAGE), donc
  // pont.redemarrer() ne convient pas : il rejoue le MEME env. On reconstruit
  // le pont sur le MEME port force (le seul serveur vite pointe dessus) avec le
  // sabotage pose en decor, apres avoir attendu la mort du pont precedent.
  pont.arreter();
  await new Promise((r) => {
    if (pont.bridge.exitCode !== null || pont.bridge.signalCode !== null) r();
    else pont.bridge.once("exit", r);
  });
  pont = await demarrerPontDeTest({
    workspace: WS,
    portForce: PORT_PONT,
    sabotage: "selecteur-liste-morte",
  });
  await gotoWithRetry(s.page, srv.baseUrl, () => document.querySelector('[data-surface="barre-haute"]') !== null);
  await ouvrirAgent(s.page, "Agent Modele");
  await s.page.click("button[aria-label='Réglages de Agent Modele']");
  await ongletReglagesAgent(s.page, "moteur");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("mesure des modèles indisponible"),
    { timeout: 15_000 }
  );
  check(true, "S3: mesure morte -> l'ecran le DIT");
  const degrade = await s.page.evaluate(() => document.body.innerText.toLowerCase());
  check(
    !/Opus 4\.8|Sonnet 5|Haiku 4\.5|Fable 5/i.test(degrade),
    "S3: AUCUNE retombee silencieuse sur la table locale - zero modele propose"
  );
  await s.page.screenshot({ path: path.join(CAPTURES, "selecteur-modeles-indisponible.png") });

  check(s.consoleErrors.length === 0, `S4: 0 erreur console (${s.consoleErrors.join(" | ")})`);
} finally {
  if (s) await s.close();
  if (srv) srv.stop();
  pont.arreter();
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
