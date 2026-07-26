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

import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
} from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";
import { ouvrirAgent } from "./portes.mjs";

const { check, done } = makeCheck();
fs.mkdirSync("verify/captures", { recursive: true });

try {
  execSync("fuser -k 8790/tcp 2>/dev/null");
} catch {
  /* port libre */
}
const bridge = spawn("node", ["sidecar/src/dev-bridge.mjs"], {
  stdio: ["ignore", "pipe", "inherit"],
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

// Ce scenario CLIQUE sur de vrais reglages : il modifie donc l'agent.json de
// l'agent teste. Une verification qui laisse la configuration de l'utilisateur
// dans l'etat ou son dernier clic l'a mise n'est pas rejouable - et pire, elle
// change silencieusement le modele d'un agent reel. On releve l'etat AVANT et
// on le restaure dans le `finally`.
const FICHE = `${process.env.HOME}/AgentDesk/agents/dev/agent.json`;
const ficheAvant = fs.existsSync(FICHE) ? fs.readFileSync(FICHE, "utf8") : null;

const srv = await startPreview({
  command: "./node_modules/.bin/vite --port {port} --strictPort",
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
    return { texte, boutons };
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

  check(
    opus.boutons >= 6,
    `Opus : les niveaux mesures sont proposes (${opus.boutons} choix, defaut SDK inclus)`
  );
  check(
    opus.texte.includes("xhigh"),
    "Opus : le niveau xhigh mesure est bien offert"
  );
  check(
    opus.texte.includes("mesurées auprès du SDK"),
    "Opus : l'ecran dit que la capacite est MESUREE (pas supposee)"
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
  bridge.kill();
  // Restauration de la fiche telle qu'elle etait avant le scenario.
  if (ficheAvant !== null) fs.writeFileSync(FICHE, ficheAvant);
}
done();
