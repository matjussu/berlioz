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
const continuer = page.getByRole("button", { name: "Continuer" });
const proposition = page.locator("[data-compris]");
const deborde = () => page.locator(".v2-ecran").evaluate((e) => e.scrollWidth - e.clientWidth);
try {
  await page.goto("http://localhost:1421/v2.html?exemple#reglages/automatisations");
  await une("resume-du-matin").waitFor();
  check((await compte()) === 3, "l'adresse mène droit aux trois automatisations");
  check(/demain à 8h30/.test(await une("resume-du-matin").innerText()) && /texte remis à principal, aujourd'hui/.test(await une("resume-du-matin").innerText()), "prochain et dernier passage se lisent");
  check((await une("dependances").locator('[data-dernier="abandonne"]').count()) === 1 && /posait une question/.test(await une("dependances").innerText()), "un passage abandonné dit pourquoi");
  check(/en pause/i.test(await une("sauvegarde").innerText()) && /pas encore passé/.test(await une("sauvegarde").innerText()), "une automatisation en pause le dit");

  await phrase.fill("tous les jours à 18h, demande à principal le résumé");
  await continuer.click();
  await proposition.waitFor();
  check(/Tous les jours à 18h, écrire à principal/.test(await proposition.innerText()) && (await compte()) === 3, "Berlioz montre ce qu'il a compris, et n'a rien créé");
  await proposition.getByRole("button", { name: "Annuler" }).click();
  check((await proposition.count()) === 0 && (await compte()) === 3, "annuler ne crée rien");
  await continuer.click();
  await page.locator('[data-action="confirmer"]').click();
  await page.waitForFunction(() => document.querySelectorAll("[data-automatisation]").length === 4);
  check((await phrase.inputValue()) === "", "confirmer la crée, et la phrase s'efface");

  await phrase.fill("tous les jours à 18h, le résumé");
  await continuer.click();
  await proposition.waitFor();
  check((await page.locator('[data-action="confirmer"]').count()) === 0 && /pas à qui/.test(await proposition.innerText()), "sans destinataire, rien à confirmer");
  const creer = proposition.getByRole("button", { name: "Créer" });
  const manque = proposition.locator("[data-manque]");
  check((await creer.isDisabled()) && /Choisis à qui/.test(await manque.innerText()), "aucun destinataire n'est choisi à ma place, et « Créer » reste éteint");
  await proposition.getByRole("button", { name: "Annuler" }).click();

  await phrase.fill("demande le résumé à principal");
  await continuer.click();
  await proposition.waitFor();
  check(/à quelle heure/.test(await proposition.innerText()) && (await proposition.locator("[data-correction]").count()) === 1, "une phrase incomplète ouvre la correction et dit ce qui manque");
  check((await proposition.locator('.v2-choix [aria-pressed="true"]').count()) === 0 && (await proposition.locator('input[type="time"]').count()) === 0, "sans horaire compris, aucune forme n'est choisie d'avance");
  check((await creer.isDisabled()) && /quand/.test(await manque.innerText()), "et « Créer » reste éteint");
  await proposition.getByRole("button", { name: "Certains jours" }).click();
  check((await creer.isDisabled()) && /manque l'heure/.test(await manque.innerText()), "une forme sans heure ne suffit pas");
  await proposition.locator('input[type="time"]').fill("07:15");
  for (const j of ["mardi", "mercredi", "jeudi", "vendredi"]) await proposition.getByRole("button", { name: j }).click();
  await proposition.locator('[data-champ="agent"]').selectOption("");
  await proposition.locator('[data-champ="projet"]').selectOption("boutique");
  check((await creer.isEnabled()) && (await manque.count()) === 0 && (await compte()) === 4, "complet, « Créer » s'allume");
  await creer.click();
  await page.waitForFunction(() => document.querySelectorAll("[data-automatisation]").length === 5);
  check(/^Chaque lundi à 7h15, à un agent neuf sur boutique/.test(await page.locator(".v2-automatisation-phrase").last().innerText()), "corrigée, sa phrase dit ce qui se passera");

  await une("sauvegarde").getByRole("switch").click();
  await page.locator('[data-automatisation="sauvegarde"][data-active="true"]').waitFor();
  check(true, "la bascule la remet en marche");
  await une("sauvegarde").locator('[data-action="modifier"]').click();
  await une("sauvegarde").locator('input[type="number"]').fill("5");
  check((await une("sauvegarde").getByRole("button", { name: "Enregistrer" }).isDisabled()) && /15 minutes/.test(await une("sauvegarde").locator("[data-manque]").innerText()), "moins de 15 minutes ne s'enregistre pas");
  await une("sauvegarde").locator('input[type="number"]').fill("45");
  await une("sauvegarde").getByRole("button", { name: "Enregistrer" }).click();
  await une("sauvegarde").getByText("Toutes les 45 minutes", { exact: false }).first().waitFor();
  await une("sauvegarde").locator('[data-action="lancer"]').click();
  await une("sauvegarde").locator('[data-dernier="remis"]').waitFor();
  check(true, "modifier et lancer maintenant");
  await une("sauvegarde").locator('[data-action="supprimer"]').click();
  await une("sauvegarde").getByRole("button", { name: "non", exact: true }).click();
  check((await une("sauvegarde").count()) === 1, "supprimer se confirme");
  await une("sauvegarde").locator('[data-action="supprimer"]').click();
  await page.locator('[data-action="supprimer-oui"]').click();
  await une("sauvegarde").waitFor({ state: "detached" });
  await une("dependances").locator('[data-action="modifier"]').click();
  for (const largeur of [1440, 1024]) {
    await page.setViewportSize({ width: largeur, height: 720 });
    check((await deborde()) === 0, `à ${largeur} px, rien ne déborde`);
  }

  await page.locator('[data-page="accueil"]').click();
  await page.locator('[data-agent="boutique-5"] button').first().click();
  await page.locator('[data-page="reglages"]').click();
  await page.locator('[data-onglet="automatisations"]').click();
  await une("resume-du-matin").locator('[data-action="modifier"]').click();
  check((await deborde()) === 0, "à 1024 px avec une fiche ouverte, la correction tient aussi");
  await page.locator("[data-fermer]").click();

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('[data-page="projets"]').click();
  await page.locator('[data-projet="application"]').click();
  await page.locator('[data-action="ouvrir-ici"]:enabled').waitFor();
  const blocs = (n) => page.getByRole("region", { name: n }).count();
  check((await blocs("Où en est-on")) + (await blocs("Décisions")) + (await blocs("Artefacts")) === 0, "sans donnée, pas de bloc vide");
  await page.locator('[data-action="liste-projets"]').click();
  await page.locator('[data-projet="boutique"]').click();
  await page.getByRole("region", { name: "Où en est-on" }).waitFor();
  check((await blocs("Décisions")) === 1 && (await blocs("Artefacts")) === 1, "où en est-on, décisions et artefacts sont à leur place");
  check(await page.locator('[data-document="maquette-panier.html"]').isDisabled(), "ni texte ni image : ça ne s'ouvre pas");
  await page.locator('[data-document="README.md"]').click();
  const panneau = page.locator("[data-lecture]");
  await panneau.getByText("montre le texte tel quel", { exact: false }).waitFor();
  await page.keyboard.press("Escape");
  await panneau.waitFor({ state: "detached" });
  await page.locator('[data-document="CLAUDE.md"]').click();
  await panneau.getByRole("button", { name: "Fermer" }).click();
  await panneau.waitFor({ state: "detached" });
  await page.locator('[data-document="accueil.png"]').click();
  check(await panneau.locator("img").evaluate((i) => i.decode().then(() => i.naturalWidth > 0)), "une image d'artefact se montre");
  await page.keyboard.press("Escape");
  await panneau.waitFor({ state: "detached" });
  check(true, "un document s'ouvre dans le panneau, et se ferme par Échap ou par le bouton");
  check(s.consoleErrors.length === 0, "aucune erreur console");
} finally {
  await s.close();
}
done();
