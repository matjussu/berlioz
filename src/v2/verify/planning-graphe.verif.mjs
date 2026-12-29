// Vérifie le planning et le graphe sur les données d'exemple : le dessin et les gestes,
// jamais le service. Lancer `pnpm dev:v2` d'abord, puis
// `VERIFY_KIT=<dossier du harnais> node src/v2/verify/planning-graphe.verif.mjs`.
import { launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
const { page } = s;
page.setDefaultTimeout(5000);
await page.setViewportSize({ width: 1440, height: 900 });
const allerA = (p) => page.locator(`[data-page="${p}"]`).click();
const boite = (sel) => page.locator(sel).evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, d: r.right, b: r.bottom }; });
const carte = (nom) => `[data-carte="${nom}"]`;
const message = (...a) => page.evaluate((x) => window.berliozExemple.message(...x), a);
try {
  await page.goto("http://localhost:1421/v2.html?exemple");
  await page.waitForSelector("[data-agent]");

  await allerA("planning");
  const lignes = await page.locator("[data-planning]").evaluateAll((l) => l.map((e) => e.dataset.planning));
  check(lignes.join() === "rapport-1,vitrine-2,travail-3,application-1,boutique-5", `une ligne par mission ouverte : ${lignes.join(", ")}`);
  const cases = await page.locator('[data-planning="boutique-5"] [data-colonne]').evaluateAll((l) => l.map((e) => `${e.dataset.colonne}:${e.querySelectorAll(".v2-carte-tache").length}`));
  check(cases.join() === "a-faire:3,en-cours:1,t-attend:0,fait:0", `les tâches dans leur colonne : ${cases.join(", ")}`);
  for (const largeur of [1440, 1180, 1024]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    const deborde = async () => page.locator("[data-surface=planning]").evaluate((m) =>
      [...m.querySelectorAll('[role="cell"], [role="rowheader"]')].filter((c) => [...c.querySelectorAll("*")].some((e) => e.getBoundingClientRect().right > c.getBoundingClientRect().right + 1)).map((c) => c.innerText));
    check((await deborde()).length === 0, `à ${largeur} px, rien ne déborde de sa colonne ${(await deborde()).join(" | ")}`);
    await page.locator('[data-planning="vitrine-2"] [data-colonne="t-attend"] button').click();
    check((await page.getByRole("tab", { selected: true }).innerText()).toLowerCase() === "mission", `à ${largeur} px, une tâche ouvre la mission de son agent`);
    await page.waitForTimeout(400);
    check((await deborde()).length === 0, `à ${largeur} px, fiche ouverte, rien ne déborde ${(await deborde()).join(" | ")}`);
    await page.locator("[data-fermer]").click();
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  await allerA("graphe");
  await page.waitForSelector("[data-carte]");
  const cartes = await page.locator("[data-carte]").evaluateAll((l) => l.map((e) => e.dataset.carte));
  check(cartes.length === 7 && !cartes.includes("rapport-1"), `les sept agents allumés, pas l'interrompu : ${cartes.join(", ")}`);
  const traits = await page.locator("[data-trait]").evaluateAll((l) => l.map((e) => e.dataset.trait).sort());
  check(traits.join() === "boutique-5>boutique-5.maquettiste-1,boutique-5>boutique-5.relecteur-1,principal>application-1,principal>boutique-5,principal>travail-3,principal>vitrine-2", `traits : ${traits.join(", ")}`);
  await page.waitForTimeout(800);
  check((await page.locator("[data-carre]").count()) === 0, "sans message, aucun carré");
  await message("boutique-5.maquettiste-1", "principal", true);
  await page.waitForTimeout(300);
  check((await page.locator("[data-carre], [data-plein]").count()) === 0, "un message refusé ne fait rien passer");
  await message("boutique-5.maquettiste-1", "boutique-5");
  await page.locator("[data-carre]").waitFor();
  const depart = await boite("[data-carre]");
  await page.waitForTimeout(1200);
  const plusTard = await boite("[data-carre]");
  const [enfant, parent] = [await boite(carte("boutique-5.maquettiste-1")), await boite(carte("boutique-5"))];
  check(plusTard.y < depart.y && plusTard.y > parent.y && depart.y < enfant.b, "le carré remonte de l'équipier vers son agent");
  await page.locator("[data-carre]").waitFor({ state: "detached" });
  check((await page.locator("[data-plein]").getAttribute("data-trait")) === "boutique-5>boutique-5.maquettiste-1", "puis le trait reste plein, lui seul");

  const avant = { u: await boite(carte("application-1")), j: await boite(carte("principal")), b: await boite(carte("boutique-5")), c: await boite(carte("boutique-5.maquettiste-1")) };
  await page.mouse.move(avant.b.x + 20, avant.b.y + 10);
  await page.mouse.down();
  await page.mouse.move(avant.b.x + 90, avant.b.y + 60, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  const apres = { u: await boite(carte("application-1")), b: await boite(carte("boutique-5")), c: await boite(carte("boutique-5.maquettiste-1")) };
  check(Math.abs(apres.b.x - avant.b.x - 70) <= 10 && Math.abs(apres.b.y - avant.b.y - 50) <= 10, "une carte se pose à la main");
  check(apres.u.x === avant.u.x && apres.u.y === avant.u.y, "sans déplacer les autres");
  check(Math.abs(apres.c.x - avant.c.x - (apres.b.x - avant.b.x)) < 1, "ses équipiers la suivent");
  check((await page.locator("[data-fiche]").count()) === 0, "et la déplacer n'ouvre pas sa fiche");
  await allerA("accueil");
  await allerA("graphe");
  await page.waitForSelector(carte("boutique-5"));
  const revenu = { b: await boite(carte("boutique-5")), j: await boite(carte("principal")) };
  check(Math.abs(revenu.b.x - revenu.j.x - (apres.b.x - avant.j.x)) < 2, "elle garde sa place quand on change de page");

  // Une vue réglée à la main d'abord : elle ne doit pas cacher la carte lue, fiche ouverte.
  const fond = await boite("[data-surface=graphe]");
  await page.mouse.move(fond.x + 20, fond.y + 20);
  await page.mouse.down();
  await page.mouse.move(fond.x + 120, fond.y + 60, { steps: 5 });
  await page.mouse.up();
  await page.locator('[data-action="recentrer"]').waitFor();
  const maquettiste = await boite(carte("boutique-5.maquettiste-1"));
  await page.mouse.click(maquettiste.x - 12, (maquettiste.y + maquettiste.b) / 2);
  await page.getByText("Entre boutique-5.maquettiste-1 et boutique-5").waitFor();
  await page.locator("[data-courrier]").first().waitFor();
  check((await page.locator("[data-courrier]").count()) === 3 && (await page.locator("[data-refuse]").count()) === 0, "un clic sur un trait ouvre le courrier entre les deux, et lui seul");
  await page.waitForTimeout(500);
  const [c, m] = [await boite(carte("boutique-5.maquettiste-1")), await boite("[data-surface=graphe]")];
  check(c.x >= m.x && c.d <= m.d && c.d - c.x > 145, `fiche ouverte, la carte lue reste en vue et lisible (${Math.round(c.d - c.x)} px)`);
  await page.locator("[data-fermer]").click();
  await page.locator(carte("vitrine-2")).click();
  await page.locator('[data-fiche="vitrine-2"] .xterm-rows').waitFor();
  check(true, "un clic sur une carte ouvre sa fiche, sur son terminal");
  check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" | ")}`);
} finally {
  await s.close();
}
done();
