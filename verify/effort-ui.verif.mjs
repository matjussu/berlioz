// Verif NIVEAU DE REFLEXION (effort) en MODE NAVIGATEUR, sur superviseur REEL.
//
// Ce que ce scenario prouve, et qui ne peut pas se prouver a sec : que l'ecran
// se cale sur la capacite MESUREE aupres du SDK (`supportedModels()`), et donc
// qu'il ne propose JAMAIS un curseur inerte.
//
// Deux cas, exiges par l'ordre :
//   - un modele qui gere l'effort (Opus 4.8) -> le choix est propose ;
//   - un modele qui ne le gere PAS (Haiku 4.5) -> pas de curseur, une mention.
// Le second est le cas honnete : c'est lui qui distingue "reglage indisponible"
// de "reglage qui ne sert a rien sans le dire".
//
// Cout : ce scenario ne consomme AUCUN tour d'agent (pas de chat). La mesure
// des capacites ouvre une session en entree-flux sans pousser de message.
// Il n'est pas dans `test:sec` car il demarre un vrai superviseur.
//
// Usage : node verify/effort-ui.verif.mjs

import fs from "node:fs";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
} from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { ouvrirAgent, ongletReglagesAgent } from "./portes.mjs";

const { check, done } = makeCheck();
fs.mkdirSync("verify/captures", { recursive: true });

// Pont de test ISOLE sur un port libre, jamais 8790 (BACKLOG 6.17).
const pont = await demarrerPontDeTest({ workspace: `${process.env.HOME}/AgentDesk` });

// Ce scenario CLIQUE sur de vrais reglages : il modifie donc l'agent.json de
// l'agent teste. Une verification qui laisse la configuration de l'utilisateur
// dans l'etat ou son dernier clic l'a mise n'est pas rejouable - et pire, elle
// change silencieusement le modele d'un agent reel. On releve l'etat AVANT et
// on le restaure dans le `finally`.
const FICHE = `${process.env.HOME}/AgentDesk/agents/dev/agent.json`;
const ficheAvant = fs.existsSync(FICHE) ? fs.readFileSync(FICHE, "utf8") : null;

const srv = await startPreview({
  command: pont.viteCommand(),
});
const s = await launchPage({ device: "desktop" });

/** Ouvre le panneau de reglages du premier agent liste. */
async function ouvrirReglages(page) {
  // Le bouton "Reglages de X" vit dans l'en-tete du PANNEAU AGENT, qui glisse
  // depuis la droite : il faut donc ouvrir l'agent d'abord. Avant la refonte
  // du 26/07, la fenetre agent etait l'ecran par defaut et le bouton etait
  // toujours la.
  if (!(await page.$('[data-surface="panneau-agent"]'))) {
    await ouvrirAgent(page, "Main");
  }
  await page.click("button[aria-label^='Réglages de']");
  await ongletReglagesAgent(page, "moteur");
  await page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("niveau de réflexion"),
    { timeout: 15_000 }
  );
}

/** Texte du bloc "Niveau de reflexion" + presence d'un choix cliquable. */
async function lireBlocEffort(page) {
  return page.evaluate(() => {
    const titre = [...document.querySelectorAll("span")].find(
      (n) => n.textContent?.trim() === "Niveau de réflexion"
    );
    const bloc = titre?.closest("div")?.parentElement;
    const texte = bloc?.innerText ?? "";
    // Un "curseur" = un bouton de niveau reellement cliquable dans ce bloc.
    const boutons = bloc ? [...bloc.querySelectorAll("button")].length : 0;
    // Le niveau PRESELECTIONNE (aria-checked). Depuis l'ordre 2onglets, plus de
    // pseudo-choix « defaut » : quand aucun effort n'est enregistre, on coche le
    // defaut reel du SDK (medium).
    const coche = bloc?.querySelector('[role="radio"][aria-checked="true"]')?.getAttribute("data-niveau") ?? null;
    return { texte, boutons, coche };
  });
}

try {
  await s.page.setViewportSize({ width: 1440, height: 950 });
  await gotoWithRetry(s.page, srv.baseUrl, () =>
    document.querySelector('[data-surface="barre-haute"]') !== null
  );
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("main"), {
    timeout: 30_000,
  });
  await ouvrirReglages(s.page);

  // ---------- CAS 1 : modele qui gere l'effort ----------
  await s.page.click("button:has-text('Opus 4.8')");
  // La capacite est MESUREE aupres du SDK : laisser le temps a la mesure.
  await s.page.waitForFunction(
    () => !document.body.innerText.toLowerCase().includes("mesure des capacités"),
    { timeout: 60_000 }
  );
  await settle(s.page, { extraMs: 400 });
  const opus = await lireBlocEffort(s.page);

  // Ordre 2onglets : le pseudo-choix « defaut » est retire. Opus gere les 5
  // niveaux mesures (low, medium, high, xhigh, max), donc 5 boutons - plus le 6e
  // « defaut » d'avant.
  check(
    opus.boutons === 5,
    `Opus : les 5 niveaux mesures sont proposes, sans pseudo-choix « defaut » (${opus.boutons} choix)`
  );
  check(
    opus.texte.includes("xhigh"),
    "Opus : le niveau xhigh mesure est bien offert"
  );
  // Le defaut REEL (medium) est PRESELECTIONNE quand l'agent n'a pas d'effort
  // enregistre (ordre 2onglets), au lieu de ne rien cocher ou d'un bouton « defaut ».
  check(
    opus.coche === "medium",
    `Opus : le defaut reel (medium) est preselectionne (coche : ${opus.coche})`
  );
  await s.page.screenshot({ path: "verify/captures/effort-5a-supporte.png" });

  // ---------- CAS 2 : modele SANS effort ----------
  await s.page.click("button:has-text('Haiku 4.5')");
  await s.page.waitForFunction(
    () => document.body.innerText.toLowerCase().includes("ne gère pas le niveau de réflexion"),
    { timeout: 30_000 }
  );
  await settle(s.page, { extraMs: 400 });
  const haiku = await lireBlocEffort(s.page);

  check(
    haiku.boutons === 0,
    `Haiku : AUCUN curseur propose (${haiku.boutons} bouton(s)) - la regle rouge`
  );
  check(
    haiku.texte.includes("ne gère pas le niveau de réflexion"),
    "Haiku : la raison est NOMMEE, pas un bloc vide sans explication"
  );
  await s.page.screenshot({ path: "verify/captures/effort-5a-non-supporte.png" });

  check(
    s.consoleErrors.length === 0,
    `0 erreur console page (${s.consoleErrors.length} constatee(s))`
  );
  if (s.consoleErrors.length) console.error(s.consoleErrors);
} finally {
  await s.close();
  srv.stop();
  pont.arreter();
  // Restauration de la fiche telle qu'elle etait avant le scenario.
  if (ficheAvant !== null) fs.writeFileSync(FICHE, ficheAvant);
}
done();
