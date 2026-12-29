// Les images du README, sur les données d'exemple : `VERIFY_KIT=<dossier du harnais> pnpm images:v2`.
import path from "node:path";
import { HEURE, atelier, dossierNeuf, ouvrir, racine } from "./photo.mjs";

const sortie = path.join(racine, "docs/v2/images");
// À côté d'une fiche, la liste des agents tient entière : aucune ligne coupée.
const AVEC_FICHE = 934;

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

const listeEntiere = async (page) => {
  if (await page.evaluate(() => [...document.querySelectorAll(".v2-lignes")].some((l) => l.scrollHeight > l.clientHeight + 1))) throw new Error("la liste des agents est coupée, change la hauteur");
};

await atelier(async (photographier) => {
  dossierNeuf(sortie);
  for (const { nom, ...image } of IMAGES) {
    const { length } = await photographier(path.join(sortie, `${nom}.png`), { ...image, souris: [720, (image.hauteur ?? 900) - 1], controler: listeEntiere });
    console.log(`docs/v2/images/${nom}.png  ${Math.round(length / 1024)} Ko`);
  }
});
