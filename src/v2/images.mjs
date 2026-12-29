// Les images du README, sur les données d'exemple : `VERIFY_KIT=<dossier du harnais> pnpm images:v2`.
// Le jour et l'heure sont fixés, les animations arrêtées : deux passages sur le même dessin se valent.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { launchPage } from "./verify/kit.mjs";

const racine = fileURLToPath(new URL("../..", import.meta.url));
const sortie = path.join(racine, "docs/v2/images");
const HEURE = new Date("2026-12-29T14:50:00+01:00");
// À côté d'une fiche, la liste des agents tient entière : aucune ligne coupée.
const AVEC_FICHE = 934;

const ouvrir = async (page, nom) => {
  await page.locator(`[data-agent="${nom}"] button`).first().click();
  await page.locator(`[data-fiche="${nom}"] .xterm-rows`).waitFor();
};
const IMAGES = [
  // Plus haut que les autres : les agents au travail sont en bas de la liste.
  { nom: "1-accueil", hauteur: 1160 },
  { nom: "1-accueil-sombre", hauteur: 1160, sombre: true },
  { nom: "2-fiche-terminal", hauteur: AVEC_FICHE, poser: (p) => ouvrir(p, "boutique-5") },
  {
    nom: "3-mission",
    hauteur: AVEC_FICHE,
    poser: async (p) => {
      await ouvrir(p, "boutique-5");
      await p.getByRole("tab", { name: "Mission" }).click();
      await p.locator("[data-tache]").first().waitFor();
    },
  },
  {
    // Un carré ne passe que si les animations tournent ; l'heure posée le tient à mi-chemin.
    nom: "4-graphe",
    ancre: "graphe",
    anime: true,
    poser: async (p) => {
      await p.locator("[data-carte]").first().waitFor();
      await p.evaluate(() => window.berliozExemple.message("boutique-5.maquettiste-1", "boutique-5"));
      await p.clock.setFixedTime(HEURE.getTime() + 1100);
      await p.locator("[data-carre]").waitFor();
    },
  },
  { nom: "5-projet", ancre: "projets/boutique", poser: (p) => p.locator("[data-document]").first().waitFor() },
  { nom: "6-automatisations", ancre: "reglages/automatisations", poser: (p) => p.locator("[data-automatisation]").first().waitFor() },
];

const vite = await createServer({ root: racine, configFile: path.join(racine, "vite.config.ts"), server: { port: 1431, strictPort: false }, logLevel: "error" });
await vite.listen();
const base = `http://localhost:${vite.httpServer.address().port}/v2.html?exemple`;
const { page: premiere, close } = await launchPage({ device: "desktop" });
fs.mkdirSync(sortie, { recursive: true });
try {
  for (const { nom, ancre = "", hauteur = 900, sombre, anime, poser } of IMAGES) {
    const contexte = await premiere.context().browser().newContext({
      viewport: { width: 1440, height: hauteur },
      deviceScaleFactor: 2,
      colorScheme: sombre ? "dark" : "light",
      reducedMotion: anime ? "no-preference" : "reduce",
      locale: "fr-FR",
      timezoneId: "Europe/Paris",
    });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.setFixedTime(HEURE);
    await page.goto(`${base}#${ancre}`);
    await page.locator("main").waitFor();
    await poser?.(page);
    await page.evaluate(() => document.fonts.ready);
    // L'étiquette « Exemple » sert à qui dessine ; la légende du README le dira.
    await page.addStyleTag({ content: ".v2-exemple { display: none !important; }" });
    await page.mouse.move(720, hauteur - 1);
    await page.waitForTimeout(700);
    if (await page.evaluate(() => [...document.querySelectorAll(".v2-lignes")].some((l) => l.scrollHeight > l.clientHeight + 1))) throw new Error(`${nom} : la liste des agents est coupée, change la hauteur`);
    const fichier = path.join(sortie, `${nom}.png`);
    await page.screenshot({ path: fichier, caret: "hide" });
    if (erreurs.length) throw new Error(`${nom} : ${erreurs.join(" | ")}`);
    console.log(`${path.relative(racine, fichier)}  ${Math.round(fs.statSync(fichier).size / 1024)} Ko`);
    await contexte.close();
  }
} finally {
  await close();
  await vite.close();
}
