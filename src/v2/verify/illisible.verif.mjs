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
  check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" | ")}`);
} finally {
  await s.close();
}
done();
