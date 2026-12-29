// Vérifie les automatisations, le panneau de lecture et les blocs d'un projet sur les
// données d'exemple : le dessin et les gestes, jamais le service. Lancer `pnpm dev:v2`
// d'abord, puis `VERIFY_KIT=<dossier du harnais> node src/v2/verify/automatisations.verif.mjs`.
import { launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
const { page } = s;
page.setDefaultTimeout(5000);
await page.setViewportSize({ width: 1440, height: 900 });
const une = (slug) => page.locator(`[data-automatisation="${slug}"]`);
const compte = () => page.locator("[data-automatisation]").count();
const phrase = page.locator(".v2-phrase textarea");
const continuer = page.getByRole("button", { name: "Continue" });
const proposition = page.locator("[data-compris]");
const deborde = () => page.locator(".v2-ecran").evaluate((e) => e.scrollWidth - e.clientWidth);
try {
  await page.goto("http://localhost:1421/v2.html?exemple#reglages/automatisations");
  await une("morning-summary").waitFor();
  check((await compte()) === 3, "l'adresse mène droit aux trois automatisations");
  check(/tomorrow at 08:30/.test(await une("morning-summary").innerText()) && /text delivered to main, today/.test(await une("morning-summary").innerText()), "prochain et dernier passage se lisent");
  check((await une("dependencies").locator('[data-dernier="abandonne"]').count()) === 1 && /was asking a question/.test(await une("dependencies").innerText()), "un passage abandonné dit pourquoi");
  check(/paused/i.test(await une("backup").innerText()) && /not run yet/.test(await une("backup").innerText()), "une automatisation en pause le dit");

  await phrase.fill("every day at 18:00, ask main for the summary");
  await continuer.click();
  await proposition.waitFor();
  check(/Every day at 18:00, write to main/.test(await proposition.innerText()) && (await compte()) === 3, "Berlioz montre ce qu'il a compris, et n'a rien créé");
  await proposition.getByRole("button", { name: "Cancel" }).click();
  check((await proposition.count()) === 0 && (await compte()) === 3, "annuler ne crée rien");
  await continuer.click();
  await page.locator('[data-action="confirmer"]').click();
  await page.waitForFunction(() => document.querySelectorAll("[data-automatisation]").length === 4);
  check((await phrase.inputValue()) === "", "confirmer la crée, et la phrase s'efface");

  await phrase.fill("every day at 18:00, the summary");
  await continuer.click();
  await proposition.waitFor();
  check((await page.locator('[data-action="confirmer"]').count()) === 0 && /Who should get it/.test(await proposition.innerText()), "sans destinataire, rien à confirmer");
  const creer = proposition.getByRole("button", { name: "Create" });
  const manque = proposition.locator("[data-manque]");
  check((await creer.isDisabled()) && /Choose who gets it/.test(await manque.innerText()), "aucun destinataire n'est choisi à ma place, et « Créer » reste éteint");
  await proposition.getByRole("button", { name: "Cancel" }).click();

  await phrase.fill("ask main for the summary");
  await continuer.click();
  await proposition.waitFor();
  check(/When should it run/.test(await proposition.innerText()) && (await proposition.locator("[data-correction]").count()) === 1, "une phrase incomplète ouvre la correction et dit ce qui manque");
  check((await proposition.locator('.v2-choix [aria-pressed="true"]').count()) === 0 && (await proposition.locator('input[type="time"]').count()) === 0, "sans horaire compris, aucune forme n'est choisie d'avance");
  check((await creer.isDisabled()) && /when/.test(await manque.innerText()), "et « Créer » reste éteint");
  await proposition.getByRole("button", { name: "Some days" }).click();
  check((await creer.isDisabled()) && /Choose a time/.test(await manque.innerText()), "une forme sans heure ne suffit pas");
  await proposition.locator('input[type="time"]').fill("07:15");
  for (const j of ["Tuesday", "Wednesday", "Thursday", "Friday"]) await proposition.getByRole("button", { name: j }).click();
  await proposition.locator('[data-champ="agent"]').selectOption("");
  await proposition.locator('[data-champ="projet"]').selectOption("shop");
  check((await creer.isEnabled()) && (await manque.count()) === 0 && (await compte()) === 4, "complet, « Créer » s'allume");
  await creer.click();
  await page.waitForFunction(() => document.querySelectorAll("[data-automatisation]").length === 5);
  check(/^Every Monday at 07:15, to a new agent on shop/.test(await page.locator(".v2-automatisation-phrase").last().innerText()), "corrigée, sa phrase dit ce qui se passera");

  await une("backup").getByRole("switch").click();
  await page.locator('[data-automatisation="backup"][data-active="true"]').waitFor();
  check(true, "la bascule la remet en marche");
  await une("backup").locator('[data-action="modifier"]').click();
  await une("backup").locator('input[type="number"]').fill("5");
  check((await une("backup").getByRole("button", { name: "Save" }).isDisabled()) && /15 minutes/.test(await une("backup").locator("[data-manque]").innerText()), "moins de 15 minutes ne s'enregistre pas");
  await une("backup").locator('input[type="number"]').fill("45");
  await une("backup").getByRole("button", { name: "Save" }).click();
  await une("backup").getByText("Every 45 minutes", { exact: false }).first().waitFor();
  await une("backup").locator('[data-action="lancer"]').click();
  await une("backup").locator('[data-dernier="remis"]').waitFor();
  check(true, "modifier et lancer maintenant");
  await une("backup").locator('[data-action="supprimer"]').click();
  await une("backup").getByRole("button", { name: "no", exact: true }).click();
  check((await une("backup").count()) === 1, "supprimer se confirme");
  await une("backup").locator('[data-action="supprimer"]').click();
  await page.locator('[data-action="supprimer-oui"]').click();
  await une("backup").waitFor({ state: "detached" });
  await une("dependencies").locator('[data-action="modifier"]').click();
  for (const largeur of [1440, 1024]) {
    await page.setViewportSize({ width: largeur, height: 720 });
    check((await deborde()) === 0, `à ${largeur} px, rien ne déborde`);
  }

  await page.locator('[data-page="accueil"]').click();
  await page.locator('[data-agent="shop-5"] button').first().click();
  await page.locator('[data-page="reglages"]').click();
  await page.locator('[data-onglet="automatisations"]').click();
  await une("morning-summary").locator('[data-action="modifier"]').click();
  check((await deborde()) === 0, "à 1024 px avec une fiche ouverte, la correction tient aussi");
  await page.locator("[data-fermer]").click();

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('[data-page="projets"]').click();
  await page.locator('[data-projet="app"]').click();
  await page.locator('[data-action="ouvrir-ici"]:enabled').waitFor();
  const blocs = (n) => page.getByRole("region", { name: n }).count();
  check((await blocs("Where things stand")) + (await blocs("Decisions")) + (await blocs("Artifacts")) === 0, "sans donnée, pas de bloc vide");
  await page.locator('[data-action="liste-projets"]').click();
  await page.locator('[data-projet="shop"]').click();
  await page.getByRole("region", { name: "Where things stand" }).waitFor();
  check((await blocs("Decisions")) === 1 && (await blocs("Artifacts")) === 1, "où en est-on, décisions et artefacts sont à leur place");
  check(await page.locator('[data-document="cart-mockup.html"]').isDisabled(), "ni texte ni image : ça ne s'ouvre pas");
  await page.locator('[data-document="README.md"]').click();
  const panneau = page.locator("[data-lecture]");
  await panneau.getByText("shows the text as it is", { exact: false }).waitFor();
  await page.keyboard.press("Escape");
  await panneau.waitFor({ state: "detached" });
  await page.locator('[data-document="CLAUDE.md"]').click();
  await panneau.getByRole("button", { name: "Close" }).click();
  await panneau.waitFor({ state: "detached" });
  await page.locator('[data-document="home.png"]').click();
  check(await panneau.locator("img").evaluate((i) => i.decode().then(() => i.naturalWidth > 0)), "une image d'artefact se montre");
  await page.keyboard.press("Escape");
  await panneau.waitFor({ state: "detached" });
  check(true, "un document s'ouvre dans le panneau, et se ferme par Échap ou par le bouton");
  check(s.consoleErrors.length === 0, "aucune erreur console");
} finally {
  await s.close();
}
done();
