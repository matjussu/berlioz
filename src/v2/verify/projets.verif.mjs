// Vérifie les projets sur les données d'exemple : le dessin et les gestes, jamais le
// service. Lancer `pnpm dev:v2` d'abord, puis `VERIFY_KIT=<dossier du harnais> node src/v2/verify/projets.verif.mjs`.
import { launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
const { page } = s;
page.setDefaultTimeout(5000);
await page.setViewportSize({ width: 1440, height: 900 });
const bloc = (nom) => page.getByRole("region", { name: nom });
const deborde = () => page.locator(".v2-ecran").evaluate((e) => e.scrollWidth - e.clientWidth);
try {
  await page.goto("http://localhost:1421/v2.html?exemple");
  await page.waitForSelector("[data-agent]");
  await page.locator('[data-page="projets"]').click();
  await page.locator("[data-projet]").first().waitFor();
  check((await page.locator("[data-projet]").count()) === 5, "un projet par ligne");
  const ecart = await page.locator('[data-projet="boutique"]').evaluate((e) => {
    const image = e.querySelector(".v2-projet-image").getBoundingClientRect();
    return e.querySelector(".v2-projet-nom").getBoundingClientRect().left - image.right;
  });
  check(ecart >= 8, `le nom est à ${Math.round(ecart)} px de son image`);

  await page.locator('[data-action="ajouter-projet"]').click();
  await page.locator(".v2-ajouter input").fill("projets/x");
  await page.keyboard.press("Enter");
  await page.locator('.v2-ajouter [role="alert"]').waitFor();
  check((await page.locator("[data-projet]").count()) === 5, "un chemin refusé le dit et n'ajoute rien");
  await page.locator('[data-action="parcourir"]').click();
  await page.locator('[data-parcours="/home/exemple"]').waitFor();
  check((await page.locator(".v2-ajouter input").inputValue()) === "projets/x", "parcourir n'efface pas ce qui est tapé, et repart du dossier personnel");
  await page.locator('[data-dossier="projets"]').click();
  await page.locator('[data-dossier="carnet"]').click();
  await page.getByText("Aucun sous-dossier.").waitFor();
  check((await page.locator(".v2-ajouter input").inputValue()) === "/home/exemple/projets/carnet", "entrer dans un dossier le choisit");
  await page.locator('[data-action="dossier-parent"]').click();
  await page.locator('[data-parcours="/home/exemple/projets"]').waitFor();
  check((await page.locator(".v2-ajouter input").inputValue()) === "/home/exemple/projets", "remonter aussi");
  await page.locator(".v2-ajouter input").fill("/home/exemple/neuf");
  await page.keyboard.press("Enter");
  await page.locator('[data-surface="projet"][data-projet="neuf"]').waitFor();
  check(true, "un projet ajouté ouvre sa page");

  await page.locator('[data-action="ouvrir-ici"]').click();
  await page.locator("[data-mission]").waitFor();
  const neuf = await page.locator("[data-mission]").getAttribute("data-mission");
  check(neuf.startsWith("neuf-") && (await page.locator(`[data-fiche="${neuf}"]`).count()) === 1, "un agent ouvert ici travaille sur ce projet, et sa fiche s'ouvre");
  await page.locator("[data-fermer]").click();

  await page.locator('[data-action="liste-projets"]').click();
  await page.locator('[data-projet="boutique"]').click();
  await bloc("Reste à faire, laissé par boutique-4").waitFor();
  check((await bloc(/^Reste à faire/).locator("li").count()) === 3, "trois lignes, le reste à un clic");
  await bloc(/^Reste à faire/).getByRole("button").click();
  check((await bloc(/^Reste à faire/).locator("li").count()) === 4, "« les 4 » les montre toutes");
  await page.reload();
  await page.locator('[data-surface="projet"][data-projet="boutique"] [data-passee]').first().waitFor();
  check(true, "recharger la fenêtre revient au projet");

  await page.locator('[data-passee="boutique-4"]').click();
  await page.locator('[data-fiche="boutique-4"] .v2-rendu').waitFor();
  check((await page.locator('[data-action="terminer"], [data-action="basculer"]').count()) === 0, "une mission passée s'ouvre sur son compte rendu, sans geste");
  await page.locator('[data-passee="boutique-3"]').click();
  await page.locator("[data-lecture] pre").waitFor();
  check((await page.locator("[data-lecture]").getAttribute("data-lecture")).endsWith("boutique-3/mission.md"), "une mission dont l'agent n'est plus là se lit dans sa fiche");
  await page.keyboard.press("Escape");
  await bloc("Documents clés").getByRole("button", { name: "les 4" }).click();
  await page.locator('[data-document=".brouillon.md"]').click();
  await page.locator('[data-lecture] [role="alert"]').waitFor();
  check((await page.locator("[data-lecture] pre").count()) === 0, "un fichier refusé dit pourquoi, sans page vide");
  await page.keyboard.press("Escape");
  check((await deborde()) === 0, "rien ne déborde à côté d'une fiche");
  await page.setViewportSize({ width: 1024, height: 720 });
  await page.waitForTimeout(500);
  check((await deborde()) === 0, "ni en 1024 de large");
  await page.locator("[data-fermer]").click();
  await page.locator('[data-action="liste-projets"]').click();
  await page.locator('[data-action="ajouter-projet"]').click();
  await page.locator('[data-action="parcourir"]').click();
  await page.locator('[data-dossier="projets"]').waitFor();
  check((await deborde()) === 0, "ni quand on parcourt les dossiers");
  check(s.consoleErrors.length === 0, "aucune erreur console");
} finally {
  await s.close();
}
done();
