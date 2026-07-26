// Verif interactions de la Fenetre Agent en MODE NAVIGATEUR (vite dev +
// dev-bridge sur le workspace par defaut). Scenario REEL, rien de mocke cote
// UI : app chargee -> equipe listee (agent.list) -> un agent relance (vrai
// agent.start) -> aller-retour de chat (session Agent SDK) -> le bandeau
// d'etat affiche un modele MESURE -> 0 erreur console cote page.
//
// Note : ce scenario consomme du quota (tour d'agent reel). Il n'est PAS dans
// `test:sec` (qui reste a sec). Usage : node verify/roster-ui.verif.mjs
//
// Rappel dette (docs/NON-VERIFIE.md) : "0 erreur console" ici couvre la PAGE
// (webview via CDP), pas le stdout du superviseur en fenetre native.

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

// dev-bridge (port 8790) : kill par port puis lancement propre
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

const srv = await startPreview({
  command: "./node_modules/.bin/vite --port {port} --strictPort",
});
const s = await launchPage({ device: "desktop" });

try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () =>
    document.querySelector('[data-surface="barre-haute"]') !== null
  );
  check(true, "app chargee (titre Roster)");

  // Le REGISTRE de l'accueil liste l'equipe REELLE (agent.list). Il a remplace
  // la colonne laterale avec la refonte du 26/07 ; ce que cette assertion
  // verifie est inchange - l'equipe vient du moteur, pas d'une liste ecrite.
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("main"), {
    timeout: 30_000,
  });
  check(true, "equipe listee depuis agent.list (Main present)");

  // La conversation vit desormais dans le PANNEAU AGENT, qui glisse depuis la
  // droite. Il faut donc l'ouvrir pour juger la saisie - ce n'est pas un
  // relachement : l'assertion porte toujours sur "un agent arrete n'offre pas
  // une saisie qui ferait croire qu'il est pret".
  await ouvrirAgent(s.page, "Main");

  // Etat par defaut : agent arrete, saisie desactivee, pas de mensonge "pret".
  const composerDisabledAtRest = await s.page.evaluate(
    () => document.querySelector("main textarea")?.disabled === true
  );
  check(
    composerDisabledAtRest,
    "agent arrete = saisie desactivee (6a, pas de faux pret)"
  );
  await settle(s.page, { extraMs: 400 });
  await s.page.screenshot({ path: "verify/captures/fenetre-agent-arrete.png" });

  // Relancer Main (vrai agent.start). Le panneau est deja ouvert.
  await s.page.click("button:has-text('Relancer Main')");
  await s.page.waitForFunction(
    () => {
      const t = document.querySelector("main textarea");
      return t && !t.disabled;
    },
    { timeout: 45_000 }
  );
  check(true, "agent relance : process pret, saisie reactivee");

  // Aller-retour de chat reel
  await s.page.fill("main textarea", 'Reponds exactement : "OK ROSTER".');
  await s.page.click("button[aria-label='Envoyer']");
  // SCOPE A LA CONVERSATION. Depuis la refonte du 26/07 il y a DEUX `main`
  // dans la page : celui de l'onglet ouvert et celui du panneau agent qui
  // glisse par-dessus. `querySelector("main")` rendait le premier, donc
  // l'accueil - et la reponse de l'agent n'y apparait jamais. L'assertion ne
  // change pas, elle regarde au bon endroit.
  await s.page.waitForFunction(
    () =>
      document
        .querySelector('[data-surface="conversation-agent"]')
        ?.innerText.includes("OK ROSTER"),
    { timeout: 90_000 }
  );
  check(true, "reponse assistant recue en streaming (OK ROSTER)");

  // REGLE ROUGE : un contexte/modele affiche DOIT etre mesure. Apres un vrai
  // tour, le modele du bandeau porte une valeur (elle vient de system/init du
  // SDK) et non le rendu "non mesure".
  //
  // Deux mises a jour dictees par la repalettisation Berlioz du 26/07, et
  // aucune des deux ne relache l'assertion :
  //  - le libelle "Contexte" est rendu en capitales (`text-transform`), et
  //    `innerText` rend le texte TRANSFORME : la recherche du bandeau devient
  //    insensible a la casse ;
  //  - le tiret "—" a disparu. Il disait "il n'y a rien" alors qu'on voulait
  //    dire "je n'ai pas mesure". Le non-mesure est desormais un element du
  //    systeme, porte par un noeud `.rk-nm-creux` hachure. On le cherche donc
  //    par ce qu'il EST, pas par le caractere qu'il affichait.
  const modelMeasured = await s.page.evaluate(() => {
    const bar = [...document.querySelectorAll("div")].find((d) =>
      d.innerText.toLowerCase().startsWith("contexte")
    );
    if (!bar) return false;
    // Le rendu "non mesure" du modele, s'il est la, est un noeud dedie.
    const nonMesure = [...bar.querySelectorAll(".rk-nm-creux")].some((n) =>
      (n.getAttribute("aria-label") ?? "").toLowerCase().includes("modèle"),
    );
    if (nonMesure) return false;
    const m = bar.innerText.match(/Modèle\s*\n?\s*(.+)$/i);
    const val = (m?.[1] ?? "").trim();
    return val.length > 0;
  });
  check(modelMeasured, "bandeau d'etat : modele MESURE apres le tour (pas le rendu non-mesure)");

  await settle(s.page, { extraMs: 600 });
  await s.page.screenshot({ path: "verify/captures/fenetre-agent-actif.png" });

  check(
    s.consoleErrors.length === 0,
    `0 erreur console page (${s.consoleErrors.length} constatee(s))`
  );
  if (s.consoleErrors.length) console.error(s.consoleErrors);
} finally {
  await s.close();
  srv.stop();
  bridge.kill();
}
done();
