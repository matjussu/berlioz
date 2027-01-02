// Vérifie « Sous le capot » et les réglages sur les données d'exemple : le dessin et les
// gestes, jamais le service. Lancer `pnpm dev:v2` d'abord, puis
// `VERIFY_KIT=<dossier du harnais> node src/v2/verify/capot-reglages.verif.mjs`.
// Falsification : BERLIOZ_SABOTAGE=titres (les champs de création se calent en bas), connexions (des cartes de même largeur).
import { BASE, launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
const { page } = s;
page.setDefaultTimeout(5000);
await page.setViewportSize({ width: 1440, height: 900 });
const capot = async (nom) => {
  await page.locator(`[data-agent="${nom}"] button`).first().click();
  await page.locator(`[data-fiche="${nom}"]`).getByRole("tab", { name: "Under the hood" }).click();
  await page.locator(`[data-fiche="${nom}"] .v2-lus`).waitFor();
};
const liens = () => page.locator("[data-lien]").evaluateAll((l) => l.map((e) => e.dataset.lien));
try {
  await page.goto(`${BASE}/v2.html?exemple`);
  await page.waitForSelector("[data-agent]");
  await capot("work-3");
  check((await page.locator(".v2-capot-attente").count()) === 1 && (await page.locator("[data-serveur]").count()) === 0, "avant son premier message, la liste se dit incomplète");
  await capot("shop-5");
  check((await page.locator(".v2-capot-attente").count()) === 0, "ensuite, elle ne le dit plus");
  check((await page.locator('[data-serveur="branche"]').count()) === 4 && /failed/.test(await page.locator('[data-serveur="en-echec"]').innerText()), "les serveurs branchés, et celui en échec");
  const dessins = await page.locator("[data-serveur] svg").evaluateAll((l) => l.map((e) => `${e.dataset.icone} ${e.getAttribute("aria-hidden")}`));
  check(dessins.join() === "github true,notion true,agenda true,fichier true,micro true", `un logo pour les marques, une icône pour les autres, muets : ${dessins.join()}`);
  const texte = page.locator(".v2-capot-texte");
  check(!(await texte.isVisible()), "la consigne est repliée");
  await page.locator(".v2-repli summary").first().click();
  check(/a Berlioz agent/.test(await texte.innerText()), "et s'ouvre");
  await page.getByRole("button", { name: /more, show all/ }).click();
  check((await page.getByRole("region", { name: "Skills" }).locator("li").count()) === 11, "les skills se montrent tous à la demande");
  const ouvertes = () => page.locator("[data-fiche], [data-bande]").count();
  const avantReglages = await ouvertes();

  await page.locator('[data-page="reglages"]').click();
  await page.locator("[data-lien]").first().waitFor();
  check(avantReglages === 2 && (await ouvertes()) === 0, `aller aux réglages ferme les fiches ouvertes (${avantReglages})`);
  const avant = await liens();
  check((await page.locator('[data-champ="nom"]').count()) === 0, "le principal existe : son nom ne se change pas");
  const logos = await page.locator("[data-lien] svg").evaluateAll((l) => l.map((e) => e.dataset.icone));
  check(logos.join() === "github,vercel,claude,lien", `le logo du site devant son nom, une icône de lien sinon : ${logos.join()}`);
  await page.getByRole("button", { name: `Move down ${avant[0]}` }).click();
  await page.waitForFunction((n) => document.querySelectorAll("[data-lien]")[1].dataset.lien === n, avant[0]);
  await page.getByRole("button", { name: `Remove ${avant[2]}` }).click();
  await page.waitForFunction((n) => document.querySelectorAll("[data-lien]").length === n, avant.length - 1);
  const ajout = page.locator(".v2-champs--lien");
  await ajout.locator("input").nth(0).fill("Trial");
  await ajout.locator("input").nth(1).fill("javascript:alert(1)");
  await ajout.getByRole("button").click();
  check((await page.locator(".v2-refus").count()) === 1 && (await liens()).length === avant.length - 1, "une adresse qui n'est pas du web est refusée");
  await ajout.locator("input").nth(1).fill("example.invalid");
  await ajout.getByRole("button").click();
  await page.locator('[data-lien="Trial"]').waitFor();
  const voulu = [avant[1], avant[0], ...avant.slice(3), "Trial"];
  check((await liens()).join() === voulu.join(), `liens rangés : ${(await liens()).join(", ")}`);

  await page.locator('[data-champ="dossier"] input').fill("nowhere");
  await page.getByRole("button", { name: "Save" }).click();
  await page.locator(".v2-refus").first().waitFor();
  check(/full path/.test(await page.locator(".v2-refus").first().innerText()), "un dossier refusé le dit à côté du champ");
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  check(await page.evaluate(() => document.documentElement.classList.contains("dark")), "le mode sombre se choisit ici aussi");
  await page.locator('[data-page="accueil"]').click();
  const barre = (await page.locator(".rk-reglette-lien:not([data-action])").allTextContents()).map((t) => t.trim());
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
  await page.goto(`${BASE}/v2.html?exemple=sans-principal`);
  await page.waitForSelector("[data-agent]");
  const bloc = page.locator("[data-sans-principal]");
  const haut = async (l) => (await l.boundingBox()).y;
  check(/No main agent yet/.test(await bloc.innerText()) && (await haut(bloc)) < (await haut(page.locator("[data-agent]").first())), "sans agent principal, l'accueil le dit en première ligne");
  await page.locator('[data-page="reglages"]').click();
  check((await page.locator('[data-creer="principal"]').count()) === 1, "et les réglages proposent de le créer");
  await page.locator('[data-page="accueil"]').click();
  await page.locator('[data-action="creer-principal"]').click();
  const nom = bloc.locator('[data-champ="nom"] input');
  const creer = bloc.getByRole("button", { name: "Create the main agent" });
  await nom.fill("The one who follows all of my missions for me");
  await creer.click();
  await bloc.getByRole("alert").waitFor();
  check((await page.locator('[data-agent^="the-one"]').count()) === 0, "un nom refusé dit pourquoi, et ne crée rien");
  if (process.env.BERLIOZ_SABOTAGE === "titres") await page.addStyleTag({ content: ".v2-creer > .v2-reglage { align-self: flex-end !important; }" });
  const cales = await bloc.locator(".v2-reglage").evaluateAll((l) => l.slice(0, 2).map((e) => [e.firstElementChild, e.lastElementChild].map((x) => x.getBoundingClientRect())).map(([t, c]) => [t.top, c.top, c.bottom].join()));
  check(cales.length === 2 && cales[0] === cales[1], `« Name » et « Where it works » à la même hauteur (${cales.join(" | ")})`);
  await nom.fill("My Chief");
  await creer.click();
  await page.locator('[data-fiche="my-chief"]').waitFor();
  check((await bloc.count()) === 0 && (await page.locator('[data-agent="my-chief"] .rk-flotte-nom').textContent()) === "My Chief", "créé, il garde le nom écrit, prend sa ligne et sa fiche s'ouvre");
  await page.locator('[data-page="reglages"]').click();
  check((await page.locator('[data-creer="principal"]').count()) === 0, "et il ne se crée pas deux fois");

  // Le nom d'une connexion se lit entier tant que la ligne a la place.
  await page.addInitScript(() => (window.berliozDepart = { capot: (c) => ({ ...c, mcp: ["artifacts-and-documents", "browser-automation", "pdf", "a-very-long-name-".repeat(9)].map((nom) => ({ nom, etat: "branche", outils: 4 })) }) }));
  await page.evaluate(() => localStorage.clear());
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(`${BASE}/v2.html?exemple&noms`);
  await page.waitForSelector("[data-agent]");
  await capot("shop-5");
  await page.locator("[data-serveur]").first().waitFor();
  if (process.env.BERLIOZ_SABOTAGE === "connexions") await page.addStyleTag({ content: ".v2-connexions { display: grid !important; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); }" });
  const cartes = await page.locator("[data-serveur]").evaluateAll((l) => l.map((e) => { const n = e.querySelector("strong"); return { coupe: n.scrollWidth > n.clientWidth, large: Math.round(e.getBoundingClientRect().width), ligne: e.parentElement.clientWidth }; }));
  check(cartes.length === 4 && cartes.map((c) => c.coupe).join() === "false,false,false,true" && cartes[2].large < cartes[0].large && cartes[3].large <= cartes[3].ligne, `les connexions prennent la largeur de leur nom, dans la limite de la ligne : ${cartes.map((c) => c.large).join(", ")} sur ${cartes[0].ligne} px`);
  check(s.consoleErrors.length === 0, "aucune erreur console");
} finally {
  await s.close();
}
done();
