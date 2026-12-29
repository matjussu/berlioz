// Vérifie les projets sur les données d'exemple : le dessin et les gestes, jamais le
// service. Lancer `pnpm dev:v2` d'abord, puis `node src/v2/verify/projets.verif.mjs`.
import { launchPage, makeCheck } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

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
  const ecart = await page.locator('[data-projet="berlioz"]').evaluate((e) => {
    const image = e.querySelector(".v2-projet-image").getBoundingClientRect();
    return e.querySelector(".v2-projet-nom").getBoundingClientRect().left - image.right;
  });
  check(ecart >= 8, `le nom est à ${Math.round(ecart)} px de son image`);

  await page.locator('[data-action="ajouter-projet"]').click();
  await page.locator(".v2-ajouter input").fill("projets/x");
  await page.keyboard.press("Enter");
  await page.locator('.v2-ajouter [role="alert"]').waitFor();
  check((await page.locator("[data-projet]").count()) === 5, "un chemin refusé le dit et n'ajoute rien");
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
  await page.locator('[data-projet="berlioz"]').click();
  await bloc("Reste à faire, laissé par berlioz-0").waitFor();
  check((await bloc(/^Reste à faire/).locator("li").count()) === 3, "trois lignes, le reste à un clic");
  await bloc(/^Reste à faire/).getByRole("button").click();
  check((await bloc(/^Reste à faire/).locator("li").count()) === 4, "« les 4 » les montre toutes");
  await page.reload();
  await page.locator('[data-surface="projet"][data-projet="berlioz"] [data-passee]').first().waitFor();
  check(true, "recharger la fenêtre revient au projet");

  await page.locator('[data-passee="berlioz-0"]').click();
  await page.locator('[data-fiche="berlioz-0"] .v2-rendu').waitFor();
  check((await page.locator('[data-action="terminer"], [data-action="basculer"]').count()) === 0, "une mission passée s'ouvre sur son compte rendu, sans geste");
  check((await deborde()) === 0, "rien ne déborde à côté d'une fiche");
  await page.setViewportSize({ width: 1024, height: 720 });
  await page.waitForTimeout(500);
  check((await deborde()) === 0, "ni en 1024 de large");
  check(s.consoleErrors.length === 0, "aucune erreur console");
} finally {
  await s.close();
}
done();
