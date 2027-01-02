// Une lecture ratée se dit ratée : jamais « aucune mission », « pas de fiche » ou « aucun message ».
// Lancer `pnpm dev:v2` d'abord, puis `VERIFY_KIT=<dossier du harnais> node src/v2/verify/illisible.verif.mjs`.
import { BASE, launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
const { page } = s;
page.setDefaultTimeout(5000);
await page.setViewportSize({ width: 1440, height: 900 });
const texte = (sel) => page.locator(sel).first().innerText();
try {
  await page.addInitScript(() => (window.berliozDepart = { refus: { "mission.lire": "The mission file is gone.", "courrier.lister": "The messages are gone." } }));
  await page.goto(`${BASE}/v2.html?exemple#planning`);
  await page.locator("[data-surface=planning] > *").nth(1).waitFor();
  await page.waitForTimeout(300);
  check((await page.locator("[data-planning]").count()) === 6, `chaque agent garde sa ligne : ${await page.locator("[data-planning]").count()}`);
  check((await page.locator("[data-planning] .v2-refus", { hasText: "Unreadable file" }).count()) === 6, "et chacune dit que sa fiche ne se lit pas");
  check(!/No open mission/.test(await texte("[data-surface=planning]")), "le planning ne dit pas « Aucune mission ouverte »");
  check(/or do you want to read it first/.test(await texte("[data-surface=planning]")), "la question qui t'attend reste lisible");

  await page.locator('[data-page="accueil"]').click();
  await page.locator('[data-agent="main-agent"] button').first().click();
  check(/open missions · 6/i.test(await texte(".v2-ouvertes")) && /Unreadable file/.test(await texte(".v2-ouvertes")), `chez le principal : ${(await texte(".v2-ouvertes")).replace(/\s+/g, " ").slice(0, 80)}`);
  await page.locator("[data-fermer]").click();

  await page.locator('[data-agent="shop-5"] button').first().click();
  check(/Unreadable file/.test(await texte(".v2-bande")), "la bande de la fiche le dit");
  await page.getByRole("tab", { name: "Mission" }).click();
  check(/The mission file can't be read/.test(await texte("[data-fiche]")) && !/has no mission file/.test(await texte("[data-fiche]")), "l'onglet Mission le dit");

  const deux = await page.context().newPage();
  await deux.addInitScript(() => (window.berliozDepart = { refus: { "courrier.lister": "The messages are gone." } }));
  await deux.goto(`${BASE}/v2.html?exemple`);
  await deux.locator('[data-agent="shop-5"] button').first().click();
  await deux.getByRole("tab", { name: "Mission" }).click();
  const fiche = await deux.locator("[data-fiche]").innerText();
  check(/Cart page/.test(fiche) && /Messages aren't available/.test(fiche) && !/No messages/.test(fiche), "le courrier illisible ne se dit pas vide dans l'onglet Mission");
  // Un message reçu après une lecture ratée ne passe pas pour tout le courrier.
  await deux.evaluate(() => window.berliozExemple.message("shop-5", "main-agent"));
  await deux.getByRole("tab", { name: "Messages" }).click();
  await deux.waitForTimeout(200);
  check(/Messages aren't available/.test(await deux.locator("[data-fiche]").innerText()), "un message seul ne remplace pas le courrier illisible");

  // Rien ne se lit dès l'ouverture : l'accueil le dit. Sans la fiche d'avant, dont le bord cacherait la carte du jour.
  await deux.locator("[data-fermer]").first().click();
  await deux.locator(".v2-dock").waitFor({ state: "detached" });
  const trois = await page.context().newPage();
  await trois.addInitScript(() => (window.berliozDepart = { refus: { "aujourdhui.lire": "The service is busy.", "reglages.lire": "The service is busy." } }));
  await trois.goto(`${BASE}/v2.html?exemple`);
  await trois.locator("[data-agent]").first().waitFor();
  await trois.waitForTimeout(300);
  check(/Not read yet\./.test(await trois.getByLabel("Today", { exact: true }).innerText()), "la journée illisible se dit");
  check(/Links aren't available/.test(await trois.locator('nav[aria-label="Links"]').innerText()), "les liens illisibles se disent");

  // Déjà lu, puis la relecture échoue : la dernière lecture reste, avec son heure.
  const DATE = /(No longer updating, read at|Not updated since) \d\d:\d\d/;
  const relire = async (ancre, pret, methode, event, params, zone, garde) => {
    const p = await page.context().newPage();
    await p.setViewportSize({ width: 1440, height: 900 });
    // Sans quoi la fiche ouverte à l'étape d'avant se rouvre, et cache la journée.
    await p.addInitScript(() => localStorage.clear());
    await p.goto(`${BASE}/v2.html?exemple#${ancre}`);
    await pret(p);
    await p.waitForTimeout(300);
    check(!DATE.test(await p.locator(zone).first().innerText()), `${methode} : rien ne date tant que tout se lit`);
    await p.evaluate(([m, e, a]) => {
      window.berliozDepart.refus = { [m]: "The service is busy." };
      window.berliozExemple.annoncer(e, a);
    }, [methode, event, params]);
    await p.waitForTimeout(700);
    const lu = await p.locator(zone).first().innerText();
    check(DATE.test(lu) && garde.test(lu), `${methode} : ${DATE.exec(lu)?.[0] ?? "rien ne dit que ça date"}${garde.test(lu) ? "" : ", et la dernière lecture a disparu"}`);
    await p.close();
  };
  // Le menu des projets d'une automatisation n'offrirait que « No project ».
  const quatre = await page.context().newPage();
  await quatre.addInitScript(() => (window.berliozDepart = { refus: { "projets.lister": "The service is busy." } }));
  await quatre.goto(`${BASE}/v2.html?exemple#reglages/automatisations`);
  await quatre.locator("[data-automatisation]").first().waitFor();
  await quatre.waitForTimeout(300);
  check(/The list of projects may be out of date\. The service is busy\./.test(await quatre.locator("[data-surface=reglages]").innerText()), "les projets illisibles se disent chez les automatisations");

  const attendre = (sel) => (p) => p.locator(sel).first().waitFor();
  const fiche5 = (onglet) => async (p) => {
    await p.locator('[data-agent="shop-5"] button').first().click();
    if (onglet) await p.getByRole("tab", { name: onglet }).click();
  };
  const de5 = { agent: "shop-5" };
  await relire("planning", attendre('[data-planning="shop-5"]'), "mission.lire", "mission.change", de5, '[data-planning="shop-5"]', /Cart page/);
  await relire("accueil", fiche5("Mission"), "mission.lire", "mission.change", de5, "[data-fiche] .v2-panneau", /Rebuild the shop checkout/);
  await relire("accueil", async (p) => p.locator('[data-agent="main-agent"] button').first().click(), "mission.lire", "mission.change", { agent: "website-2" }, ".v2-ouvertes", /Put the new home page online/);
  await relire("accueil", fiche5("Under the hood"), "capot.lire", "mission.change", de5, "[data-fiche] .v2-panneau", /Instructions from Berlioz/);
  await relire("accueil", attendre("[data-email]"), "aujourdhui.lire", "aujourdhui.change", {}, '[aria-label="Today"]', /Weekly meeting/);
  await relire("projets", attendre("button[data-projet]"), "projets.lister", "projets.change", {}, "[data-surface=projets]", /shop/);
  await relire("projets/shop", attendre("[data-mission]"), "projet.lire", "projets.change", {}, "[data-surface=projet]", /All prices|Decisions/i);
  await relire("reglages/automatisations", attendre("[data-automatisation]"), "automatisations.lister", "automatisations.change", {}, "[data-surface=reglages]", /summary of the day before/);
  await relire("reglages/comptes", attendre("[data-branchement]"), "aujourdhui.lire", "aujourdhui.change", {}, "[data-surface=reglages]", /you@example\.invalid/);

  check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" | ")}`);
} finally {
  await s.close();
}
done();
