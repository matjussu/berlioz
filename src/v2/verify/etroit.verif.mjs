// Vérifie qu'une fiche ouverte laisse à chaque page sa pleine largeur, sans texte écrit à la verticale, à
// 1024 px, sur les données d'exemple. Lancer `pnpm dev:v2` d'abord, puis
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
  /** Le nom, les clics qui y mènent, et ce qui doit y être. */
  const PAGES = [
    ["accueil", [], "[data-agent]"],
    ["planning", ['[data-page="planning"]'], "[data-planning]"],
    ["graphe", ['[data-page="graphe"]'], ".v2-carte"],
    ["projets", ['[data-page="projets"]'], "button[data-projet]"],
    ["page d'un projet", ['[data-page="projets"]', 'button[data-projet="shop"]'], "[data-mission]"],
    ["réglages", ['[data-page="reglages"]'], "[data-lien]"],
    ["automatisations", ['[data-page="reglages"]', '[data-onglet="automatisations"]', '[data-automatisation="dependencies"] [data-action="modifier"]'], "[data-correction]"],
    ["comptes", ['[data-page="reglages"]', '[data-onglet="comptes"]'], "[data-branchement]"],
  ];
  for (const [nom, clics, pret] of PAGES) {
    const page = await s.page.context().newPage();
    page.setDefaultTimeout(8000);
    await page.setViewportSize({ width: 1024, height: 720 });
    // La fiche s'ouvre par l'accueil, et reste ouverte d'une page à l'autre.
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
    check(large === 1024, `${nom} : pleine largeur sous la fiche (${large} px)`);
    check((await page.locator("[data-fiche]").count()) === 1 && lus > 3 && pris.length === 0, `${nom} : ${lus} textes, ${pris.join(" ; ") || "aucun à la verticale"}`);
    await page.close();
  }
} finally {
  await s.close();
}
done();
