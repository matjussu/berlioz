// Vérifie « Sous le capot » et les réglages sur les données d'exemple : le dessin et les
// gestes, jamais le service. Lancer `pnpm dev:v2` d'abord, puis
// `VERIFY_KIT=<dossier du harnais> node src/v2/verify/capot-reglages.verif.mjs`.
import { launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
const { page } = s;
page.setDefaultTimeout(5000);
await page.setViewportSize({ width: 1440, height: 900 });
const capot = async (nom) => {
  await page.locator(`[data-agent="${nom}"] button`).first().click();
  await page.locator(`[data-fiche="${nom}"]`).getByRole("tab", { name: "Sous le capot" }).click();
  await page.locator(`[data-fiche="${nom}"] .v2-lus`).waitFor();
};
const liens = () => page.locator("[data-lien]").evaluateAll((l) => l.map((e) => e.dataset.lien));
try {
  await page.goto("http://localhost:1421/v2.html?exemple");
  await page.waitForSelector("[data-agent]");
  await capot("sans-projet-3");
  check((await page.locator(".v2-capot-attente").count()) === 1 && (await page.locator("[data-serveur]").count()) === 0, "avant son premier message, la liste se dit incomplète");
  await capot("berlioz-1");
  check((await page.locator(".v2-capot-attente").count()) === 0, "ensuite, elle ne le dit plus");
  check((await page.locator('[data-serveur="branche"]').count()) === 4 && /en échec/.test(await page.locator('[data-serveur="en-echec"]').innerText()), "les serveurs branchés, et celui en échec");
  const texte = page.locator(".v2-capot-texte");
  check(!(await texte.isVisible()), "la consigne est repliée");
  await page.locator(".v2-repli summary").first().click();
  check(/agent de travail de Berlioz/.test(await texte.innerText()), "et s'ouvre");
  await page.getByRole("button", { name: /autres, voir tout/ }).click();
  check((await page.getByRole("region", { name: "Savoir-faire" }).locator("li").count()) === 11, "les skills se montrent tous à la demande");
  await page.locator("[data-fermer]").click();

  await page.locator('[data-page="reglages"]').click();
  await page.locator("[data-lien]").first().waitFor();
  const avant = await liens();
  check((await page.locator('[data-champ="nom"]').count()) === 0, "le principal existe : son nom ne se change pas");
  await page.getByRole("button", { name: `Descendre ${avant[0]}` }).click();
  await page.waitForFunction((n) => document.querySelectorAll("[data-lien]")[1].dataset.lien === n, avant[0]);
  await page.getByRole("button", { name: `Retirer ${avant[2]}` }).click();
  await page.waitForFunction((n) => document.querySelectorAll("[data-lien]").length === n, avant.length - 1);
  const ajout = page.locator(".v2-champs--lien");
  await ajout.locator("input").nth(0).fill("Essai");
  await ajout.locator("input").nth(1).fill("javascript:alert(1)");
  await ajout.getByRole("button").click();
  check((await page.locator(".v2-refus").count()) === 1 && (await liens()).length === avant.length - 1, "une adresse qui n'est pas du web est refusée");
  await ajout.locator("input").nth(1).fill("exemple.invalid");
  await ajout.getByRole("button").click();
  await page.locator('[data-lien="Essai"]').waitFor();
  const voulu = [avant[1], avant[0], ...avant.slice(3), "Essai"];
  check((await liens()).join() === voulu.join(), `liens rangés : ${(await liens()).join(", ")}`);

  await page.locator('[data-champ="dossier"] input').fill("nulle-part");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.locator(".v2-refus").first().waitFor();
  check(/chemin complet/.test(await page.locator(".v2-refus").first().innerText()), "un dossier refusé le dit à côté du champ");
  await page.getByRole("button", { name: "Sombre", exact: true }).click();
  check(await page.evaluate(() => document.documentElement.classList.contains("dark")), "le mode sombre se choisit ici aussi");
  await page.locator('[data-page="accueil"]').click();
  const barre = (await page.locator(".rk-reglette-lien").allTextContents()).map((t) => t.trim());
  check(barre.join() === voulu.join(), "la barre de l'accueil suit");
  for (const largeur of [1440, 1024]) {
    await page.setViewportSize({ width: largeur, height: 720 });
    await page.locator('[data-page="reglages"]').click();
    await page.waitForTimeout(500);
    const d = await page.evaluate(() => {
      const e = document.querySelector(".v2-ecran");
      const nav = [...document.querySelectorAll("[data-page]")].at(-1).getBoundingClientRect().right;
      const jauge = document.querySelector("header .v2-jauge--hachure").parentElement.getBoundingClientRect().left;
      return { ecran: e.scrollWidth - e.clientWidth, barre: jauge - nav };
    });
    check(d.ecran === 0 && d.barre >= 0, `à ${largeur} px, rien ne déborde, ni la barre haute (${JSON.stringify(d)})`);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => localStorage.clear());
  await page.goto("http://localhost:1421/v2.html?exemple=sans-principal");
  await page.waitForSelector("[data-agent]");
  const bloc = page.locator("[data-sans-principal]");
  const haut = async (l) => (await l.boundingBox()).y;
  check(/Pas encore d'agent principal/.test(await bloc.innerText()) && (await haut(bloc)) < (await haut(page.locator("[data-agent]").first())), "sans agent principal, l'accueil le dit en première ligne");
  await page.locator('[data-page="reglages"]').click();
  check((await page.locator("[data-creer-principal]").count()) === 1, "et les réglages proposent de le créer");
  await page.locator('[data-page="accueil"]').click();
  await page.locator('[data-action="creer-principal"]').click();
  const nom = bloc.locator('[data-champ="nom"] input');
  const creer = bloc.getByRole("button", { name: "Créer l'agent principal" });
  await nom.fill("Mon Chef");
  await creer.click();
  await bloc.getByRole("alert").waitFor();
  check((await page.locator('[data-agent="Mon Chef"]').count()) === 0, "un nom refusé dit pourquoi, et ne crée rien");
  await nom.fill("chef");
  await creer.click();
  await page.locator('[data-fiche="chef"]').waitFor();
  check((await bloc.count()) === 0 && (await page.locator('[data-agent="chef"]').count()) === 1, "créé, il prend sa ligne et sa fiche s'ouvre");
  await page.locator('[data-page="reglages"]').click();
  check((await page.locator("[data-creer-principal]").count()) === 0, "et il ne se crée pas deux fois");
  check(s.consoleErrors.length === 0, "aucune erreur console");
} finally {
  await s.close();
}
done();
