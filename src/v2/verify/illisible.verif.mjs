// Une lecture ratée se dit ratée : jamais « aucune mission », « pas de fiche » ou « aucun message ».
// Lancer `pnpm dev:v2` d'abord, puis `VERIFY_KIT=<dossier du harnais> node src/v2/verify/illisible.verif.mjs`.
import { launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
const { page } = s;
page.setDefaultTimeout(5000);
await page.setViewportSize({ width: 1440, height: 900 });
const texte = (sel) => page.locator(sel).first().innerText();
try {
  await page.addInitScript(() => (window.berliozDepart = { refus: { "mission.lire": "fiche absente", "courrier.lister": "courrier absent" } }));
  await page.goto("http://localhost:1421/v2.html?exemple#planning");
  await page.locator("[data-surface=planning] > *").nth(1).waitFor();
  await page.waitForTimeout(300);
  check((await page.locator("[data-planning]").count()) === 6, `chaque agent garde sa ligne : ${await page.locator("[data-planning]").count()}`);
  check((await page.locator("[data-planning] .v2-refus", { hasText: "Fiche illisible" }).count()) === 6, "et chacune dit que sa fiche ne se lit pas");
  check(!/Aucune mission/.test(await texte("[data-surface=planning]")), "le planning ne dit pas « Aucune mission ouverte »");
  check(/ou tu veux la relire avant/.test(await texte("[data-surface=planning]")), "la question qui t'attend reste lisible");

  await page.locator('[data-page="accueil"]').click();
  await page.locator('[data-agent="principal"] button').first().click();
  check(/missions ouvertes · 6/i.test(await texte(".v2-ouvertes")) && /Fiche illisible/.test(await texte(".v2-ouvertes")), `chez le principal : ${(await texte(".v2-ouvertes")).replace(/\s+/g, " ").slice(0, 80)}`);
  await page.locator("[data-fermer]").click();

  await page.locator('[data-agent="boutique-5"] button').first().click();
  check(/Fiche illisible/.test(await texte(".v2-bande")), "la bande de la fiche le dit");
  await page.getByRole("tab", { name: "Mission" }).click();
  check(/La fiche de mission ne se lit pas/.test(await texte("[data-fiche]")) && !/n'a pas de fiche/.test(await texte("[data-fiche]")), "l'onglet Mission le dit");

  const deux = await page.context().newPage();
  await deux.addInitScript(() => (window.berliozDepart = { refus: { "courrier.lister": "courrier absent" } }));
  await deux.goto("http://localhost:1421/v2.html?exemple");
  await deux.locator('[data-agent="boutique-5"] button').first().click();
  await deux.getByRole("tab", { name: "Mission" }).click();
  const fiche = await deux.locator("[data-fiche]").innerText();
  check(/Page du panier/.test(fiche) && /Le courrier n'est pas disponible/.test(fiche) && !/Aucun message/.test(fiche), "le courrier illisible ne se dit pas vide dans l'onglet Mission");
  // Un message reçu après une lecture ratée ne passe pas pour tout le courrier.
  await deux.evaluate(() => window.berliozExemple.message("boutique-5", "principal"));
  await deux.getByRole("tab", { name: "Courrier" }).click();
  await deux.waitForTimeout(200);
  check(/Le courrier n'est pas disponible/.test(await deux.locator("[data-fiche]").innerText()), "un message seul ne remplace pas le courrier illisible");

  // Rien ne se lit dès l'ouverture : l'accueil le dit.
  const trois = await page.context().newPage();
  await trois.addInitScript(() => (window.berliozDepart = { refus: { "aujourdhui.lire": "service occupé", "reglages.lire": "service occupé" } }));
  await trois.goto("http://localhost:1421/v2.html?exemple");
  await trois.locator("[data-agent]").first().waitFor();
  await trois.waitForTimeout(300);
  check(/service occupé/.test(await trois.getByLabel("Aujourd'hui", { exact: true }).innerText()), "la journée illisible se dit");
  check(/Liens indisponibles/.test(await trois.locator('nav[aria-label="Liens"]').innerText()), "les liens illisibles se disent");

  // Déjà lu, puis la relecture échoue : la dernière lecture reste, avec son heure.
  const DATE = /Ne se relit plus, lu à \d\dh\d\d/;
  const relire = async (ancre, pret, methode, event, params, zone, garde) => {
    const p = await page.context().newPage();
    await p.setViewportSize({ width: 1440, height: 900 });
    // Sans quoi la fiche ouverte à l'étape d'avant se rouvre, et cache la journée.
    await p.addInitScript(() => localStorage.clear());
    await p.goto(`http://localhost:1421/v2.html?exemple#${ancre}`);
    await pret(p);
    await p.waitForTimeout(300);
    check(!DATE.test(await p.locator(zone).first().innerText()), `${methode} : rien ne date tant que tout se lit`);
    await p.evaluate(([m, e, a]) => {
      window.berliozDepart.refus = { [m]: "service occupé" };
      window.berliozExemple.annoncer(e, a);
    }, [methode, event, params]);
    await p.waitForTimeout(700);
    const lu = await p.locator(zone).first().innerText();
    check(DATE.test(lu) && garde.test(lu), `${methode} : ${DATE.exec(lu)?.[0] ?? "rien ne dit que ça date"}${garde.test(lu) ? "" : ", et la dernière lecture a disparu"}`);
    await p.close();
  };
  // Le menu des projets d'une automatisation n'offrirait que « Sans projet ».
  const quatre = await page.context().newPage();
  await quatre.addInitScript(() => (window.berliozDepart = { refus: { "projets.lister": "service occupé" } }));
  await quatre.goto("http://localhost:1421/v2.html?exemple#reglages/automatisations");
  await quatre.locator("[data-automatisation]").first().waitFor();
  await quatre.waitForTimeout(300);
  check(/Projets : service occupé/.test(await quatre.locator("[data-surface=reglages]").innerText()), "les projets illisibles se disent chez les automatisations");

  const attendre = (sel) => (p) => p.locator(sel).first().waitFor();
  const fiche5 = (onglet) => async (p) => {
    await p.locator('[data-agent="boutique-5"] button').first().click();
    if (onglet) await p.getByRole("tab", { name: onglet }).click();
  };
  const de5 = { agent: "boutique-5" };
  await relire("planning", attendre('[data-planning="boutique-5"]'), "mission.lire", "mission.change", de5, '[data-planning="boutique-5"]', /Page du panier/);
  await relire("accueil", fiche5("Mission"), "mission.lire", "mission.change", de5, "[data-fiche] .v2-panneau", /Refaire la commande/);
  await relire("accueil", async (p) => p.locator('[data-agent="principal"] button').first().click(), "mission.lire", "mission.change", { agent: "vitrine-2" }, ".v2-ouvertes", /Mettre en ligne/);
  await relire("accueil", fiche5("Sous le capot"), "capot.lire", "mission.change", de5, "[data-fiche] .v2-panneau", /La consigne de Berlioz/);
  await relire("accueil", attendre("[data-email]"), "aujourdhui.lire", "aujourdhui.change", {}, '[aria-label="Aujourd\'hui"]', /Point hebdomadaire/);
  await relire("projets", attendre("button[data-projet]"), "projets.lister", "projets.change", {}, "[data-surface=projets]", /boutique/);
  await relire("projets/boutique", attendre("[data-mission]"), "projet.lire", "projets.change", {}, "[data-surface=projet]", /Tous les prix|Décisions/i);
  await relire("reglages/automatisations", attendre("[data-automatisation]"), "automatisations.lister", "automatisations.change", {}, "[data-surface=reglages]", /résumé de la veille/);
  await relire("reglages/comptes", attendre("[data-branchement]"), "aujourdhui.lire", "aujourdhui.change", {}, "[data-surface=reglages]", /toi@exemple\.invalid/);

  check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" | ")}`);
} finally {
  await s.close();
}
done();
