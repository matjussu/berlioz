// Vérifie les projets sur les données d'exemple : le dessin et les gestes, jamais le
// service. Lancer `pnpm dev:v2` d'abord, puis `VERIFY_KIT=<dossier du harnais> node src/v2/verify/projets.verif.mjs`.
import { BASE, launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
const { page } = s;
page.setDefaultTimeout(5000);
await page.setViewportSize({ width: 1440, height: 900 });
const bloc = (nom) => page.getByRole("region", { name: nom });
const deborde = () => page.locator(".v2-ecran").evaluate((e) => e.scrollWidth - e.clientWidth);
try {
  await page.goto(`${BASE}/v2.html?exemple`);
  await page.waitForSelector("[data-agent]");
  await page.locator('[data-page="projets"]').click();
  await page.locator("[data-projet]").first().waitFor();
  check((await page.locator("[data-projet]").count()) === 5, "un projet par ligne");
  const ecart = await page.locator('[data-projet="shop"]').evaluate((e) => {
    const image = e.querySelector(".v2-projet-image").getBoundingClientRect();
    return e.querySelector(".v2-projet-nom").getBoundingClientRect().left - image.right;
  });
  check(ecart >= 8, `le nom est à ${Math.round(ecart)} px de son image`);

  await page.locator('[data-action="ajouter-projet"]').click();
  await page.locator(".v2-ajouter input").fill("projects/x");
  await page.keyboard.press("Enter");
  await page.locator('.v2-ajouter [role="alert"]').waitFor();
  check((await page.locator("[data-projet]").count()) === 5, "un chemin refusé le dit et n'ajoute rien");
  await page.locator('[data-action="parcourir"]').click();
  await page.locator('[data-parcours="/home/example"]').waitFor();
  check((await page.locator(".v2-ajouter input").inputValue()) === "projects/x", "parcourir n'efface pas ce qui est tapé, et repart du dossier personnel");
  await page.locator('[data-dossier="projects"]').click();
  await page.locator('[data-dossier="notebook"]').click();
  await page.getByText("No folders inside.").waitFor();
  check((await page.locator(".v2-ajouter input").inputValue()) === "/home/example/projects/notebook", "entrer dans un dossier le choisit");
  await page.locator('[data-action="dossier-parent"]').click();
  await page.locator('[data-parcours="/home/example/projects"]').waitFor();
  check((await page.locator(".v2-ajouter input").inputValue()) === "/home/example/projects", "remonter aussi");
  await page.locator(".v2-ajouter input").fill("/home/example/fresh");
  await page.keyboard.press("Enter");
  await page.locator('[data-surface="projet"][data-projet="fresh"]').waitFor();
  check(true, "un projet ajouté ouvre sa page");

  await page.locator('[data-action="ouvrir-ici"]').click();
  await page.locator("[data-mission]").waitFor();
  const neuf = await page.locator("[data-mission]").getAttribute("data-mission");
  check(neuf.startsWith("fresh-") && (await page.locator(`[data-fiche="${neuf}"]`).count()) === 1, "un agent ouvert ici travaille sur ce projet, et sa fiche s'ouvre");
  await page.locator("[data-fermer]").click();

  await page.locator('[data-action="liste-projets"]').click();
  await page.locator('[data-projet="shop"]').click();
  await bloc("Still to do, from shop-4").waitFor();
  check((await bloc(/^Still to do/).locator("li").count()) === 3, "trois lignes, le reste à un clic");
  await bloc(/^Still to do/).getByRole("button").click();
  check((await bloc(/^Still to do/).locator("li").count()) === 4, "« all 4 » les montre toutes");
  await page.reload();
  await page.locator('[data-surface="projet"][data-projet="shop"] [data-passee]').first().waitFor();
  check(true, "recharger la fenêtre revient au projet");

  await page.locator('[data-passee="shop-4"]').click();
  await page.locator('[data-fiche="shop-4"] .v2-rendu').waitFor();
  check((await page.locator('[data-action="terminer"], [data-action="basculer"]').count()) === 0, "une mission passée s'ouvre sur son compte rendu, sans geste");
  await page.locator('[data-passee="shop-3"]').click();
  await page.locator("[data-lecture] pre").waitFor();
  check((await page.locator("[data-lecture]").getAttribute("data-lecture")).endsWith("shop-3/mission.md"), "une mission dont l'agent n'est plus là se lit dans sa fiche");
  await page.keyboard.press("Escape");
  for (let n = await page.locator("[data-fiche], [data-bande]").count(); n; n--) await page.locator("[data-fermer]").click();
  await bloc("Key documents").getByRole("button", { name: "all 4" }).click();
  await page.locator('[data-document=".draft.md"]').click();
  await page.locator('[data-lecture] [role="alert"]').waitFor();
  check((await page.locator("[data-lecture] pre").count()) === 0, "un fichier refusé dit pourquoi, sans page vide");
  await page.keyboard.press("Escape");
  check((await deborde()) === 0, "rien ne déborde");
  await page.setViewportSize({ width: 1024, height: 720 });
  await page.waitForTimeout(500);
  check((await deborde()) === 0, "ni en 1024 de large");
  await page.locator('[data-action="liste-projets"]').click();
  await page.locator('[data-action="ajouter-projet"]').click();
  await page.locator('[data-action="parcourir"]').click();
  await page.locator('[data-dossier="projects"]').waitFor();
  check((await deborde()) === 0, "ni quand on parcourt les dossiers");
  check(s.consoleErrors.length === 0, "aucune erreur console");
} finally {
  await s.close();
}
done();
