// Vérifie l'accueil et la fiche sur les données d'exemple : le dessin et les gestes,
// jamais le service. Lancer `pnpm dev:v2` d'abord, puis `VERIFY_KIT=<dossier du harnais> node src/v2/verify/accueil.verif.mjs`.
import { launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
const { page } = s;
page.setDefaultTimeout(5000);
await page.setViewportSize({ width: 1440, height: 900 });
try {
  await page.goto("http://localhost:1421/v2.html?exemple");
  await page.waitForSelector("[data-agent]");
  const lignes = await page.locator("[data-agent]").evaluateAll((l) => l.map((e) => e.dataset.agent));
  check(
    lignes.join() === "principal,rapport-1,vitrine-2,travail-3,application-1,boutique-5,boutique-5.maquettiste-1,boutique-5.relecteur-1",
    `ordre des lignes, équipiers sous leur agent : ${lignes.join(", ")}`,
  );
  const sens = await page.locator('[data-agent="application-1"] [data-sens]').evaluateAll((l) => l.map((e) => e.dataset.sens));
  check(sens.length === 12 && sens.filter((x) => x === "commit").length === 2, `sismographe : ${sens.length} gestes, 2 commits`);
  const axes = await page.locator(".rk-sismo-axe").evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.left)}-${Math.round(r.right)}`; }));
  check(axes.length === 7 && new Set(axes).size === 1, `les 7 axes du temps sont alignés : ${[...new Set(axes)].join(", ")}`);

  const notes = page.locator("[data-note]");
  await page.getByRole("button", { name: "+ Nouvelle tâche" }).click();
  await page.getByLabel("Intitulé de la note").fill("essai");
  await page.keyboard.press("Enter");
  await page.locator("[data-note]", { hasText: "essai" }).waitFor();
  check((await notes.count()) === 4, "une note s'ajoute");
  await page.getByRole("button", { name: "Retirer : essai" }).click();
  await page.locator("[data-note]", { hasText: "essai" }).waitFor({ state: "detached" });
  check((await notes.count()) === 3, "et se retire");

  await page.locator('[data-agent="boutique-5"] .v2-sismo').click({ force: true }); // au milieu de la ligne, sur la trace
  await page.waitForSelector(".xterm-rows");
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "changer" }).click();
  await page.waitForTimeout(600);
  check(await page.locator(".xterm-rows").evaluate((e) => e.textContent.includes("/model")), "le bouton Modèle écrit /model dans le terminal");

  // Du haut d'une ligne au haut de la suivante : tout ce qu'elle porte doit y tenir.
  const chevauchent = () =>
    page.locator("[data-agent]").evaluateAll((l) => ({
      lignes: l.length,
      fautives: l.filter((e) => [...e.querySelectorAll("*")].some((x) => x.getBoundingClientRect().height > 0 && x.getBoundingClientRect().bottom > e.getBoundingClientRect().bottom + 1)).map((e) => e.dataset.agent),
    }));
  for (const ouverte of [true, false]) {
    if (!ouverte) await page.locator("[data-fermer]").first().click();
    const fautes = [];
    let vues = 0;
    for (let largeur = 1024; largeur <= 1400; largeur += 47) {
      await page.setViewportSize({ width: largeur, height: 900 });
      await page.waitForTimeout(150);
      const r = await chevauchent();
      vues += r.lignes;
      if (r.fautives.length) fautes.push(`${largeur} : ${r.fautives.join(", ")}`);
    }
    check(vues === 72 && fautes.length === 0, `fiche ${ouverte ? "ouverte" : "fermée"}, de 1024 à 1400 px, aucune ligne ne déborde sur la suivante (${vues} lignes vues) ${fautes.join(" | ")}`);
  }
  await page.locator('[data-agent="boutique-5"] button').first().click();
  await page.locator('[data-fiche="boutique-5"]').waitFor();
  for (const largeur of [1440, 1180, 1024]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    await page.waitForTimeout(400);
    const coupes = await page.locator(".v2-ligne .rk-flotte-nom").evaluateAll((l) => l.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.innerText));
    const droite = await page.locator("[data-fiche]").evaluate((e) => Math.round(e.getBoundingClientRect().right));
    check(droite <= largeur, `à ${largeur} px, la fiche tient dans la fenêtre (bord droit ${droite})`);
    check(coupes.length === 0, `à ${largeur} px, fiche ouverte, aucun nom coupé ${coupes.join(", ")}`);
  }
  check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" | ")}`);
} finally {
  await s.close();
}
done();
