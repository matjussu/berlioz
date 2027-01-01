// Vérifie qu'un message long se replie sur quatre lignes, se déplie en entier sans faire sauter la lecture,
// et qu'un message qui arrive ne replie rien, sur les données d'exemple. Lancer `pnpm dev:v2` d'abord, puis
// `VERIFY_KIT=<dossier du harnais> node src/v2/verify/courrier.verif.mjs`.
// Falsification : `BERLIOZ_SABOTAGE=colle` laisse la liste revenir en bas après un dépli ; `BERLIOZ_SABOTAGE=fin`
// laisse « show less » à la fin du message.
import { BASE, launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
const { page } = s;
page.setDefaultTimeout(8000);
await page.setViewportSize({ width: 1440, height: 900 });
if (process.env.BERLIOZ_SABOTAGE === "colle")
  await page.route("**/Courrier.tsx*", async (r) => {
    const reponse = await r.fetch();
    const code = await reponse.text();
    if (!code.includes("reste() < 1")) throw new Error("le levier ne mord plus : Courrier.tsx a changé");
    await r.fulfill({ response: reponse, body: code.replace("reste() < 1", "true") });
  });

const onglet = (nom) => page.getByRole("tab", { name: nom }).click();
const de = (morceau) => page.locator("[data-courrier]").filter({ hasText: morceau });
const MAQUETTES = "Both mockups are ready", RELECTURE = "I read the cart page again";
/** Ce que l'œil voit d'un message. */
const vu = (l) =>
  l.evaluate((li) => {
    const t = li.querySelector(".v2-courrier-texte"), b = li.querySelector("button"), p = li.closest(".v2-panneau");
    return {
      lignes: Math.round(t.clientHeight / parseFloat(getComputedStyle(t).lineHeight)),
      bouton: b && `${b.textContent} ${b.getAttribute("aria-expanded")}`,
      nom: b?.getAttribute("aria-label"),
      haut: Math.round(li.getBoundingClientRect().top - p.getBoundingClientRect().top),
      defile: Math.round(p.scrollTop),
      reste: Math.round(p.scrollHeight - p.scrollTop - p.clientHeight),
      coupe: !!li.querySelector("[data-coupe]"),
      texte: t.innerText,
    };
  });
const arrive = async () => {
  const n = await page.locator("[data-courrier]").count();
  await page.evaluate(() => window.berliozExemple.message("shop-5.reviewer-1", "shop-5"));
  return n;
};
try {
  await page.addInitScript(() => localStorage.clear());
  await page.goto(`${BASE}/v2.html?exemple`);
  await page.locator('[data-agent="shop-5"] button').first().click();
  await onglet("Messages");
  await de(MAQUETTES).waitFor();

  const replie = await vu(de(MAQUETTES));
  check(replie.lignes === 4 && replie.bouton === "show all false", `un message long montre quatre lignes, puis « show all » (${replie.lignes}, ${replie.bouton})`);
  const vieille = await vu(de("Draw two cart mockups"));
  check(vieille.bouton === null && /screenshot of each\.$/.test(vieille.texte), "une vieille ligne, sans le texte entier, montre son début, sans bouton");
  check((await vu(de(RELECTURE))).coupe === false, "replié, un message coupé ne le dit pas encore");

  // Au clavier, et avec un nom qui dit de quel message il s'agit.
  check(/^show all, message from shop-5.designer-1 to shop-5, .*\d\d:\d\d$/.test(replie.nom), `le bouton dit quel message : ${replie.nom}`);
  await page.getByRole("region", { name: "Messages" }).focus();
  await page.keyboard.press("Tab");
  check((await page.evaluate(() => document.activeElement.getAttribute("aria-label"))) === replie.nom, "Tab l'atteint");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(200);
  const deplie = await vu(de(MAQUETTES));
  check(deplie.bouton === "show less true" && deplie.lignes > 12, `déplié, il est entier (${deplie.lignes} lignes, ${deplie.bouton})`);
  check(/, in this order:\n- the total .*\n- an address .*\n- going back .*\n\nI prefer/.test(deplie.texte), "les paragraphes et la liste gardent leurs retours à la ligne");
  check((await page.evaluate(() => document.activeElement.getAttribute("aria-expanded"))) === "true", "le clavier reste sur le bouton");

  // Un message du milieu, la liste tenue en bas : rien ne saute, ni au dépli ni quand un message arrive.
  await page.setViewportSize({ width: 1440, height: 620 });
  await page.waitForTimeout(300);
  await de(RELECTURE).locator("button").scrollIntoViewIfNeeded();
  await page.locator(".v2-courrier").hover();
  await page.mouse.wheel(0, 9000);
  await page.waitForTimeout(400);
  const avant = await vu(de(RELECTURE));
  await de(RELECTURE).locator("button").click();
  await page.waitForTimeout(300);
  const apres = await vu(de(RELECTURE));
  check(avant.reste < 2 && apres.lignes > 100 && apres.haut === avant.haut && apres.reste > 1000, `déplié depuis le bas, le message garde sa place (${avant.haut} puis ${apres.haut} px, ${apres.reste} px dessous)`);
  const n = await arrive();
  await page.waitForFunction((k) => document.querySelectorAll("[data-courrier]").length === k + 1, n);
  await page.waitForTimeout(300);
  const ensuite = await vu(de(RELECTURE));
  check(ensuite.defile === apres.defile && ensuite.lignes === apres.lignes && (await vu(de(MAQUETTES))).lignes === deplie.lignes, `un message arrive : rien ne bouge, rien ne se replie (${apres.defile} puis ${ensuite.defile} px)`);
  check(ensuite.coupe && /didn't keep the rest/.test(await de(RELECTURE).innerText()), "déplié, le message coupé dit que la suite n'a pas été gardée");

  // « show less » suit la lecture : du milieu d'un message sans fin, il est sous les yeux, et il replie.
  if (process.env.BERLIOZ_SABOTAGE === "fin") await page.addStyleTag({ content: ".v2-courrier-depli { position: static !important; }" });
  await page.locator(".v2-courrier").hover();
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(400);
  const geste = () =>
    de(RELECTURE).locator("button").evaluate((b) => {
      const r = b.getBoundingClientRect(), p = b.closest(".v2-panneau").getBoundingClientRect();
      return { bas: Math.round(p.bottom - r.bottom), dessus: document.elementFromPoint(r.left + 20, r.top + r.height / 2) === b };
    });
  const milieu = { ...(await vu(de(RELECTURE))), ...(await geste()) };
  check(milieu.haut < 0 && milieu.reste > 1000 && milieu.bas === 0 && milieu.dessus, `au milieu du message, « show less » est au bas de la vue, sans texte dessous (${milieu.bas} px)`);
  if (milieu.dessus) {
    await de(RELECTURE).locator("button").click();
    await page.waitForTimeout(300);
    const duMilieu = await vu(de(RELECTURE));
    check(duMilieu.lignes === 4 && duMilieu.haut >= 0 && duMilieu.haut < 440, `il replie de là, et le début du message revient (${duMilieu.haut} px)`);
    await de(RELECTURE).locator("button").click();
    await page.waitForTimeout(300);
  }

  await page.locator(".v2-courrier").hover();
  await page.mouse.wheel(0, 90000);
  await page.waitForTimeout(400);
  await de(RELECTURE).locator("button").click();
  await page.waitForTimeout(300);
  const rendu = await vu(de(RELECTURE));
  check(rendu.lignes === 4 && rendu.haut >= 0 && rendu.haut < 440, `replié depuis sa fin, son début est sous les yeux (${rendu.haut} px)`);

  // Tenue en bas, la liste suit encore les messages.
  await page.mouse.wheel(0, 9000);
  await page.waitForTimeout(400);
  await arrive();
  await page.waitForTimeout(400);
  check((await vu(page.locator("[data-courrier]").last())).reste < 2, "en bas de la liste, un nouveau message se montre");

  // L'onglet Mission n'en montre que trois : celui qu'on a déplié le reste, à son nouveau rang.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/v2.html?exemple`);
  await page.locator('[data-agent="shop-5"] button').first().click();
  await onglet("Mission");
  await de(RELECTURE).locator("button").click();
  await arrive();
  await de("An example message").waitFor();
  const etats = await page.locator("[data-courrier] button").evaluateAll((l) => l.map((b) => b.getAttribute("aria-expanded")));
  check(etats.join() === "true" && (await vu(de(RELECTURE))).lignes > 100, `onglet Mission : un message arrive, le même reste déplié (${etats.join()})`);

  await page.locator('[data-page="graphe"]').click();
  await page.locator("[data-fermer]").click();
  await page.locator('[data-trait="shop-5>shop-5.designer-1"]').focus();
  await page.keyboard.press("Enter");
  await page.locator(".v2-filtre").waitFor();
  check((await vu(de(MAQUETTES))).bouton === "show all false", "ouvert depuis un trait du graphe, le même repli");

  const debordent = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(debordent === 0, "rien ne déborde");
  check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" | ")}`);
} finally {
  await s.close();
}
done();
