// Photographier la fenêtre sur les données d'exemple : un vite à soi, le jour et l'heure fixés, les
// animations arrêtées. D'un passage à l'autre, seul le lissage des lettres peut changer (vu le 29/12/2026
// sur deux images de docs/v2/images). Sert à images.mjs et etats.mjs.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { launchPage } from "./verify/kit.mjs";

export const racine = fileURLToPath(new URL("../..", import.meta.url));
export const HEURE = new Date("2026-12-29T14:50:00+01:00");

/** Ouvre un agent de la liste, et attend son terminal. */
export const ouvrir = async (page, nom) => {
  await page.locator(`[data-agent="${nom}"] button`).first().click();
  await page.locator(`[data-fiche="${nom}"] .xterm-rows`).waitFor();
};

/** Ce que répondrait le port du vrai service, qu'aucune image ne touche : absent, refuse, sans-jeton. */
export const service = (reponse) => async (page) => {
  // Le jeton que la page irait lire, et ce que répond le port du service.
  await page.route("**/__berlioz/service.json", (r) => r.fulfill({ json: { port: 8791, jeton: reponse === "refuse" ? "x" : "" } }));
  await page.route((u) => u.hostname === "127.0.0.1", (r) => (reponse === "absent" ? r.abort() : r.fulfill({ status: 200, body: "" })));
};
/** Un geste du faux service (exemple/service.ts, `berliozExemple`), une fois l'écran rempli : une coupure
 *  plus tôt montrerait l'accueil sans sa journée. */
export const jouer = (geste, ...arguments_) => async (page) => {
  await page.locator('[data-surface]:not([data-surface="accueil"]), [data-email]').first().waitFor({ state: "attached" });
  await page.evaluate(([g, a]) => window.berliozExemple[g](...a), [geste, arguments_]);
};

/** L'écran a lu, puis `methode` se met à échouer et un événement le fait relire. */
export const nePlusRelire = (methode, evenement, params = {}) => async (page) => {
  await page.evaluate((m) => (window.berliozDepart.refus = { [m]: "Berlioz can't read this right now. Try again in a few minutes." }), methode);
  await jouer("annoncer", evenement, params)(page);
  await page.getByText(/No longer updating|Not updated since/).first().waitFor({ state: "attached" });
};

/** Donne à `faire` la fonction qui prend une image, et range tout après. */
export async function atelier(faire) {
  const vite = await createServer({ root: racine, configFile: path.join(racine, "vite.config.ts"), server: { port: 1431, strictPort: false, watch: null }, logLevel: "error" });
  await vite.listen();
  const base = `http://localhost:${vite.httpServer.address().port}/v2.html?exemple`;
  const { page: premiere, close } = await launchPage({ device: "desktop" });
  // Un navigateur piloté cache ses barres de défilement : on les veut, une liste qui défile se voit à sa barre.
  const navigateur = await premiere.context().browser().browserType().launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });

  /** `cas` : la valeur de `?exemple`. `depart` : une fonction jouée dans la page, ce que le faux service
   *  montre dès l'ouverture (`Depart`, exemple/service.ts). `poser` : les gestes avant l'image.
   *  `souris` : par défaut dans le coin du compte des agents, où rien ne réagit au survol. */
  async function photographier(fichier, { cas = "", ancre = "", largeur = 1440, hauteur = 900, sombre, anime, heure = HEURE, souris = [largeur - 1, 1], depart, avant, poser, controler }) {
    const contexte = await navigateur.newContext({
      viewport: { width: largeur, height: hauteur },
      deviceScaleFactor: 2,
      colorScheme: sombre ? "dark" : "light",
      reducedMotion: anime ? "no-preference" : "reduce",
      locale: "en-GB",
      timezoneId: "Europe/Paris",
    });
    try {
      const page = await contexte.newPage();
      page.setDefaultTimeout(10_000);
      // Rien ne sort de la page : ni vers le vrai service, ni vers internet.
      await contexte.route((u) => u.protocol.startsWith("http") && u.hostname !== "localhost", (r) => r.abort());
      const erreurs = [];
      page.on("pageerror", (e) => erreurs.push(e.message));
      await page.clock.setFixedTime(heure);
      if (depart) await page.addInitScript({ content: `window.berliozDepart = (${depart})();` });
      await avant?.(page);
      await page.goto(`${base}${cas && `=${cas}`}#${ancre}`);
      await page.locator("main").waitFor();
      await poser?.(page);
      await page.evaluate(() => document.fonts.ready);
      // L'étiquette « Exemple » sert à qui dessine ; la légende le dira.
      await page.addStyleTag({ content: ".v2-exemple { display: none !important; }" });
      await page.mouse.move(...souris);
      await page.waitForTimeout(700);
      await controler?.(page);
      const image = await page.screenshot({ path: fichier, caret: "hide" });
      if (erreurs.length) throw new Error(erreurs.join(" | "));
      return image;
    } finally {
      await contexte.close();
    }
  }

  try {
    await faire(photographier);
  } finally {
    await navigateur.close();
    await close();
    await vite.close();
  }
}

/** Vide le dossier de ses images d'avant : un état retiré ne laisse pas la sienne. */
export function dossierNeuf(dossier) {
  fs.mkdirSync(dossier, { recursive: true });
  for (const f of fs.readdirSync(dossier)) if (/^\d.*\.png$/.test(f)) fs.rmSync(path.join(dossier, f));
}
