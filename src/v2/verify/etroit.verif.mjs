// Vérifie qu'une fiche ouverte laisse à chaque page sa pleine largeur, sans texte écrit à la verticale, à
// 1024 px, et qu'elle se ferme en allant aux projets ou aux réglages, sur les données d'exemple. Lancer `pnpm dev:v2` d'abord, puis
// `VERIFY_KIT=<dossier du harnais> node src/v2/verify/etroit.verif.mjs`.
import { BASE, launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
/** Les textes dont une ligne ne porte que trois caractères ou moins, sur trois lignes ou plus. */
const debout = () => {
  const pris = [];
  let lus = 0;
  const tour = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
  for (let n = tour.nextNode(); n; n = tour.nextNode()) {
    const texte = n.data.trim();
    if (!texte || !n.parentElement.checkVisibility() || n.parentElement.closest(".sr-only")) continue;
    lus += 1;
    const plage = document.createRange();
    plage.selectNodeContents(n);
    const lignes = new Set([...plage.getClientRects()].map((r) => Math.round(r.top))).size;
    if (lignes >= 3 && texte.length / lignes <= 3) pris.push(`« ${texte} » sur ${lignes} lignes`);
  }
  return { lus, pris };
};
try {
  /** Le nom, les clics qui y mènent, ce qui doit y être, et les fiches qui restent ouvertes. */
  const PAGES = [
    ["accueil", [], "[data-agent]", 1],
    ["planning", ['[data-page="planning"]'], "[data-planning]", 1],
    ["graphe", ['[data-page="graphe"]'], ".v2-carte", 1],
    ["projets", ['[data-page="projets"]'], "button[data-projet]", 0],
    ["page d'un projet", ['[data-page="projets"]', 'button[data-projet="shop"]'], "[data-mission]", 0],
    ["fiche ouverte depuis un projet", ['[data-page="projets"]', 'button[data-projet="shop"]', '[data-mission="shop-5"]'], "[data-fiche]", 1],
    ["retour à la liste des projets", ['[data-page="projets"]', 'button[data-projet="shop"]', '[data-mission="shop-5"]', '[data-action="liste-projets"]'], "button[data-projet]", 0],
    ["réglages", ['[data-page="reglages"]'], "[data-lien]", 0],
    ["automatisations", ['[data-page="reglages"]', '[data-onglet="automatisations"]', '[data-automatisation="dependencies"] [data-action="modifier"]'], "[data-correction]", 0],
    ["comptes", ['[data-page="reglages"]', '[data-onglet="comptes"]'], "[data-branchement]", 0],
  ];
  for (const [nom, clics, pret, fiches] of PAGES) {
    const page = await s.page.context().newPage();
    page.setDefaultTimeout(8000);
    await page.setViewportSize({ width: 1024, height: 720 });
    // La fiche s'ouvre par l'accueil ; le planning et le graphe la gardent.
    await page.addInitScript(() => localStorage.clear());
    await page.goto(`${BASE}/v2.html?exemple#accueil`);
    await page.locator('[data-agent="shop-5"] button').first().click();
    await page.locator('[data-fiche="shop-5"] .xterm-rows').waitFor();
    // Un clic du programme : la fiche peut couvrir ce bouton, et c'est la page qu'on regarde.
    for (const c of clics) await page.locator(c).first().evaluate((e) => e.click());
    await page.locator(pret).first().waitFor();
    await page.waitForTimeout(400);
    const { lus, pris } = await page.evaluate(debout);
    const large = await page.locator("main").evaluate((e) => e.getBoundingClientRect().width);
    check(large === 1024, `${nom} : pleine largeur (${large} px)`);
    const restees = await page.locator("[data-fiche]").count();
    check(restees === fiches, `${nom} : ${fiches ? "la fiche est ouverte" : "la fiche s'est fermée"} (${restees})`);
    check(lus > 3 && pris.length === 0, `${nom} : ${lus} textes, ${pris.join(" ; ") || "aucun à la verticale"}`);
    await page.close();
  }
} finally {
  await s.close();
}
done();
