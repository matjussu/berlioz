// Vérifie la mission dans la fiche sur les données d'exemple : le dessin et les gestes,
// jamais le service. Lancer `pnpm dev:v2` d'abord, puis `VERIFY_KIT=<dossier du harnais> node src/v2/verify/mission.verif.mjs`.
import { launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
const { page } = s;
page.setDefaultTimeout(5000);
await page.setViewportSize({ width: 1440, height: 900 });
const ouvrir = (nom) => page.locator(`[data-agent="${nom}"] button`).first().click();
const onglet = (nom) => page.getByRole("tab", { name: nom });
const lu = (sel) => page.locator(sel).innerText();
try {
  await page.goto("http://localhost:1421/v2.html?exemple");
  await page.waitForSelector("[data-agent]");

  const chevauche = await page.locator('[data-agent="rapport-1"]').evaluate((e) => {
    const puce = e.querySelector("[data-etat]").getBoundingClientRect();
    return e.querySelector('[data-action="rallumer"]').getBoundingClientRect().left - puce.right;
  });
  check(chevauche >= 8, `mission interrompue : Rallumer à ${Math.round(chevauche)} px de l'état`);
  await page.locator('[data-agent="rapport-1"] [data-action="rallumer"]').click();
  await page.locator('[data-agent="rapport-1"][data-etat="demarre"]').waitFor();
  await page.locator('[data-agent="rapport-1"][data-etat="travaille"]').waitFor();
  check(true, "Rallumer depuis l'accueil relance l'agent, qui reprend son tour");

  await ouvrir("boutique-5");
  check(/Page du panier[\s\S]*Adresse et livraison/.test(await lu(".v2-bande")), "la bande dit la tâche en cours et la suivante");
  await onglet("Mission").click();
  const taches = await page.locator("[data-tache]").evaluateAll((l) => l.map((e) => e.dataset.tache));
  check(taches.join() === "fait,fait,en-cours,a-faire,a-faire,a-faire", `tâches : ${taches.join(", ")}`);
  check((await page.locator(".v2-bloc").count()) === 7, "les sept blocs de la planche");

  const equipiers = page.getByRole("button", { name: /^Équipiers ·/ });
  await equipiers.click();
  check(await page.getByRole("button", { name: "Allumer un équipier" }).isDisabled(), "sans rôle, pas d'équipier");
  await page.getByLabel("Rôle de l'équipier").fill("testeur");
  await page.keyboard.press("Enter");
  await page.locator('[data-agent="boutique-5.testeur-1"][data-sous]').waitFor();
  check(/· 3/.test(await equipiers.innerText()), "l'équipier allumé apparaît sous son agent et dans le compte");
  await equipiers.click();

  await ouvrir("boutique-5.maquettiste-1");
  check(/maquette du panier/.test(await lu(".v2-bande")), "la fiche d'un équipier dit son rôle");
  check((await onglet("Mission").count()) === 0, "et n'a pas d'onglet Mission");
  await onglet("Courrier").click();
  check((await page.locator("[data-courrier][data-refuse]").count()) === 1, "un refus se voit comme tel");
  check((await page.locator("[data-courrier][data-pas-parti]").innerText()).includes("Pas arrivé"), "un message accepté mais pas arrivé se voit comme tel");

  await ouvrir("boutique-5");
  await onglet("Mission").click();
  await page.locator('[data-action="terminer"]').click();
  await page.getByRole("button", { name: "Annuler" }).click();
  await page.waitForTimeout(1800);
  check((await page.locator('[data-agent="boutique-5"]').count()) === 1, "Annuler ne termine rien");
  await page.locator('[data-action="terminer"]').click();
  await page.locator('[data-action="confirmer-fin"]').click();
  await page.getByText("écrit son compte rendu").waitFor();
  await page.locator('[data-agent="boutique-5"]').waitFor({ state: "detached" });
  check((await page.locator('[data-agent^="boutique-5"]').count()) === 0, "terminée : l'agent et ses équipiers quittent l'accueil");
  check(/Ce qui reste[\s\S]*Le paiement/.test(await lu(".v2-rendu")), "le compte rendu reste lisible dans la fiche");

  await ouvrir("principal");
  check((await page.locator("[data-ouverte]").count()) === 3, "missions ouvertes du principal : trois lignes d'abord");
  await page.getByRole("button", { name: "1 de plus" }).click();
  const ouvertes = await page.locator("[data-ouverte]").evaluateAll((l) => l.map((e) => e.dataset.ouverte));
  check(ouvertes.join() === "vitrine-2,travail-3,application-1,rapport-1", `missions ouvertes chez le principal : ${ouvertes.join(", ")}`);
  const basculer = page.locator('[data-fiche="principal"] [data-action="basculer"]');
  await basculer.click();
  check(await page.locator('[data-agent="principal"][data-etat="libre"]').isVisible(), "éteindre le principal demande une confirmation");
  await basculer.click();
  await page.locator('[data-agent="principal"][data-etat="eteint"]').waitFor();
  check(true, "confirmé, il s'éteint et reste en tête");
  await page.goto("http://localhost:1421/v2.html?exemple");
  await page.locator('[data-agent="boutique-5"] button').first().click();
  check((await page.locator("[data-fiche] [data-etat]").first().textContent()) === "Travaille", "un agent qui attend son équipier travaille");
  await page.locator('[data-attend="boutique-5.relecteur-1"] button').click();
  await page.locator('[data-fiche="boutique-5.relecteur-1"]').waitFor();
  check(true, "sa fiche dit qui il attend, et y mène");
  check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" | ")}`);
} finally {
  await s.close();
}
done();
