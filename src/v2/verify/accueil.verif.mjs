// Vérifie l'accueil et la fiche sur les données d'exemple : le dessin et les gestes,
// jamais le service. Lancer `pnpm dev:v2` d'abord, puis `VERIFY_KIT=<dossier du harnais> node src/v2/verify/accueil.verif.mjs`.
import { BASE, launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
const { page } = s;
page.setDefaultTimeout(5000);
await page.setViewportSize({ width: 1440, height: 900 });
try {
  await page.goto(`${BASE}/v2.html?exemple`);
  await page.waitForSelector("[data-agent]");
  const lignes = await page.locator("[data-agent]").evaluateAll((l) => l.map((e) => e.dataset.agent));
  check(
    lignes.join() === "website-2,report-1,app-1,shop-5,shop-5.designer-1,shop-5.reviewer-1,main-agent,work-3",
    `ce qui attend un geste, ce qui travaille, ce qui est prêt, équipiers sous leur agent : ${lignes.join(", ")}`,
  );
  const traits = () => page.locator("[data-tete]").evaluateAll((l) => l.map((e) => e.dataset.agent).join());
  check((await traits()) === "app-1,main-agent", `un trait plein avant le deuxième et le troisième groupe : ${await traits()}`);
  await page.locator(".v2-ligne-phrase").first().waitFor();
  const phrase = (nom) => page.locator(`[data-agent="${nom}"] .v2-ligne-phrase`).allInnerTexts();
  check((await phrase("website-2")).join() === "Put the new home page online." && (await phrase("work-3")).length === 0, "sous le nom, la mission de l'agent, ou rien");
  const orange = await page.locator("[data-agent] .v2-puce").evaluateAll((l) => l.filter((e) => getComputedStyle(e).backgroundColor === "rgb(255, 74, 0)").map((e) => e.closest("[data-agent]").dataset.agent).join());
  check(orange === "website-2", `une seule pastille pleine : ${orange}`);
  await page.evaluate(() => document.fonts.ready);
  {
    const police = await page.evaluate(() => [getComputedStyle(document.querySelector(".v2-ligne-question")).fontFamily, [...document.fonts].filter((f) => f.family.includes("Space Grotesk") && f.status === "loaded").length]);
    check(police[0].includes("Space Grotesk") && police[1] > 0, `les phrases se lisent en Space Grotesk, chargée : ${police.join(" ; ")}`);
  }
  const sens = await page.locator('[data-agent="app-1"] [data-sens]').evaluateAll((l) => l.map((e) => e.dataset.sens));
  check(sens.length === 12 && sens.filter((x) => x === "commit").length === 2, `sismographe : ${sens.length} gestes, 2 commits`);
  const axes = await page.locator(".rk-sismo-axe").evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.left)}-${Math.round(r.right)}`; }));
  check(axes.length === 6 && new Set(axes).size === 1, `les 6 axes du temps sont alignés : ${[...new Set(axes)].join(", ")}`);

  const notes = page.locator("[data-note]");
  await page.getByRole("button", { name: "New note" }).click();
  await page.getByLabel("Text of the note").fill("trial");
  await page.keyboard.press("Enter");
  await page.locator("[data-note]", { hasText: "trial" }).waitFor();
  check((await notes.count()) === 4, "une note s'ajoute");
  await page.getByRole("button", { name: "Remove: trial" }).click();
  await page.locator("[data-note]", { hasText: "trial" }).waitFor({ state: "detached" });
  check((await notes.count()) === 3, "et se retire");

  // La liste ne se réordonne pas sous la souris. Falsification (BERLIOZ_SABOTAGE=souris) : la souris reste dehors.
  const ordre = () => page.locator("[data-agent]:not([data-sous])").evaluateAll((l) => l.map((e) => e.dataset.agent).join());
  await page.mouse.move(700, 5);
  if (process.env.BERLIOZ_SABOTAGE !== "souris") await page.locator('[data-agent="app-1"]').hover();
  await page.evaluate(() => window.berliozExemple.poserAgent("work-3", { etat: "t-attend", question: "Which one?" }));
  await page.locator('[data-agent="work-3"][data-etat="t-attend"]').waitFor();
  check((await ordre()) === "website-2,report-1,app-1,shop-5,main-agent,work-3", `souris sur la liste, un agent qui se met à attendre garde sa place : ${await ordre()}`);
  await page.mouse.move(700, 5);
  await page.waitForTimeout(100);
  check((await ordre()) === "website-2,report-1,work-3,app-1,shop-5,main-agent", `souris sortie, il monte : ${await ordre()}`);
  await page.locator('[data-agent="app-1"]').hover();
  await page.evaluate(() => window.berliozExemple.poserAgent("work-3", { etat: "libre", question: null }));
  await page.waitForTimeout(5400);
  check((await ordre()) === "website-2,report-1,app-1,shop-5,main-agent,work-3", `souris immobile cinq secondes, la liste se remet en ordre : ${await ordre()}`);
  await page.locator('[data-agent="work-3"] button').first().focus();
  await page.mouse.move(700, 5);
  await page.evaluate(() => window.berliozExemple.poserAgent("work-3", { etat: "travaille" }));
  await page.waitForTimeout(200);
  check((await ordre()) === "website-2,report-1,app-1,shop-5,work-3,main-agent" && (await page.evaluate(() => document.activeElement.closest("[data-agent]")?.dataset.agent)) === "work-3", "une ligne qui change de place garde le focus");

  const raison = await page.locator('[data-agent="report-1"] .v2-ligne-raison').innerText();
  check(/^Stopped (today|yesterday) at \d\d:\d\d, halfway through\.$/.test(raison), `l'agent interrompu dit ce que le service sait de l'arrêt : ${raison}`);
  check((await page.locator('[data-agent="main-agent"] .rk-flotte-nom').textContent()) === "main", "le nom affiché se lit, pas l'identifiant");

  await page.locator('[data-agent="website-2"] [data-action="repondre"]').click();
  await page.locator('[data-fiche="website-2"] .xterm-rows').waitFor();
  check((await page.locator('[data-fiche="website-2"] [aria-selected="true"]').innerText()).toLowerCase() === "terminal", "Reply ouvre la fiche sur le terminal");
  await page.locator('[data-fermer]').first().click();
  await page.locator('[data-action="ajouter-lien"]').click();
  await page.waitForTimeout(200);
  check(await page.evaluate(() => document.activeElement?.dataset.champ === "nom-lien"), "+ Link mène au champ où un lien s'ajoute");
  await page.locator('[data-page="accueil"]').click();
  await page.locator("[data-agent]").first().waitFor();

  // Le ciel : grand jusqu'à trois lignes, bandeau à partir de cinq, et rien ne bouge à quatre.
  const eteindre = (...noms) => page.evaluate((l) => l.forEach((n) => window.berliozExemple.poserAgent(n, { etat: "eteint" })), noms);
  const ciel = async () => ({ lignes: await page.locator("[data-agent]").count(), haut: await page.locator(".rk-ciel").evaluate((e) => Math.round(e.getBoundingClientRect().height)) });
  const vus = [await ciel()];
  await eteindre("shop-5.designer-1", "shop-5.reviewer-1", "shop-5", "work-3");
  // Le temps que leur ligne se vide.
  await page.waitForTimeout(800);
  vus.push(await ciel());
  await eteindre("app-1");
  await page.waitForTimeout(800);
  vus.push(await ciel());
  check(vus.map((v) => v.lignes).join() === "8,4,3" && vus[0].haut === vus[1].haut && vus[0].haut < 215 && vus[2].haut > 300, `ciel : ${vus.map((v) => `${v.lignes} lignes, ${v.haut} px`).join(" ; ")}`);
  await page.reload();
  await page.locator("[data-email]").first().waitFor();

  await page.locator('[data-agent="shop-5"] .v2-sismo').click({ force: true }); // au milieu de la ligne, sur la trace
  await page.waitForSelector(".xterm-rows");
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "change" }).click();
  await page.waitForTimeout(600);
  check(await page.locator(".xterm-rows").evaluate((e) => e.textContent.includes("/model")), "le bouton Modèle écrit /model dans le terminal");

  // Du haut d'une ligne au haut de la suivante : tout ce qu'elle porte doit y tenir.
  const chevauchent = () =>
    page.locator("[data-agent]").evaluateAll((l) => ({
      lignes: l.length,
      fautives: l.filter((e) => [...e.querySelectorAll("*")].some((x) => !x.matches(".v2-pli") && x.getBoundingClientRect().height > 0 && x.getBoundingClientRect().bottom > e.getBoundingClientRect().bottom + 1)).map((e) => e.dataset.agent),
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
  // La fiche vient par-dessus : rien ne bouge dessous. Falsification : BERLIOZ_SABOTAGE=cote la remet à côté de la page.
  if (process.env.BERLIOZ_SABOTAGE === "cote") await page.addStyleTag({ content: ".v2-dock { position: relative !important; flex: none; }" });
  const dessous = () => page.evaluate(() => {
    const boite = (e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map((n) => Math.round(n * 10) / 10).join(" "); };
    return { page: boite(document.querySelector("main")), ciel: boite(document.querySelector(".rk-ciel")), sismos: [...document.querySelectorAll(".v2-sismo")].map(boite), lignes: [...document.querySelectorAll("[data-agent]")].map(boite) };
  });
  for (const largeur of [1440, 1180, 1024]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    await page.waitForTimeout(400);
    const avant = await dessous();
    await page.locator('[data-agent="shop-5"] button').first().click();
    await page.locator('[data-fiche="shop-5"] .xterm-rows').waitFor();
    await page.waitForTimeout(500);
    const apres = await dessous();
    check(avant.sismos.length === 6 && JSON.stringify(avant) === JSON.stringify(apres), `à ${largeur} px, la fiche ouverte ne déplace rien : page ${apres.page}, premier sismographe ${avant.sismos[0]} puis ${apres.sismos[0]}`);
    const lu = await page.evaluate(() => {
      const dock = document.querySelector(".v2-dock").getBoundingClientRect();
      const droite = (e) => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect().right; };
      const caches = (q, d) => [...document.querySelectorAll(q)].filter((e) => d(e) > dock.left).map((e) => e.textContent);
      return { bord: dock.right, noms: caches(".v2-ligne .rk-flotte-nom", droite), etats: caches(".v2-ligne-etat .v2-puce", (e) => e.getBoundingClientRect().right), marques: [...document.querySelectorAll("[data-lue]")].map((e) => e.dataset.agent).join() };
    });
    check(lu.bord <= largeur && lu.noms.length === 0, `à ${largeur} px, la fiche tient dans la fenêtre et aucun nom ne passe dessous ${lu.noms.join(", ")}`);
    if (largeur === 1440) check(lu.etats.length === 0, `à ${largeur} px, aucun état non plus ${lu.etats.join(", ")}`);
    check(lu.marques === "shop-5", `l'agent dont la fiche est ouverte est marqué, et lui seul (${lu.marques})`);
    await page.locator('[data-agent="app-1"] button').first().click({ position: { x: 60, y: 20 } });
    await page.locator('[data-fiche="app-1"]').waitFor();
    for (let n = 2; n; n--) await page.locator("[data-fermer]").click();
    await page.locator(".v2-dock").waitFor({ state: "detached" });
    check((await page.locator("[data-lue]").count()) === 0, "un clic à gauche ouvre l'autre fiche ; fermées, plus de marque");
  }
  // Ce que son bord couperait se réduit ou se cache. Falsification : BERLIOZ_SABOTAGE=bord.
  const coupes = () => page.evaluate(() => {
    const main = document.querySelector("main");
    const bord = document.querySelector(".v2-dock").getBoundingClientRect().left;
    const vus = [];
    const textes = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    for (let n; (n = textes.nextNode()); ) {
      const e = n.parentElement;
      if (!n.data.trim() || e.closest(".sr-only") || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const g = document.createRange();
      g.selectNodeContents(n);
      let { left, right } = g.getBoundingClientRect();
      for (let x = e; x !== main; x = x.parentElement) if (getComputedStyle(x).overflowX !== "visible") { const b = x.getBoundingClientRect(); left = Math.max(left, b.left); right = Math.min(right, b.right); }
      if (right > left) vus.push({ texte: n.data, coupe: left < bord && right > bord + 1, avant: right <= bord + 1 });
    }
    const boites = [...main.querySelectorAll(".v2-puce, .rk-chip-sq, .rk-chip-sqh, .rk-reglette-lien, .rk-ciel-carte")].filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((e) => [e.className, e.getBoundingClientRect()]);
    return { lus: vus.filter((v) => v.avant).length, coupes: [...vus.filter((v) => v.coupe).map((v) => v.texte), ...boites.filter(([, b]) => b.left < bord && b.right > bord + 1).map(([c]) => c)], etats: main.querySelector(".v2-lignes").dataset.etats, marques: main.querySelectorAll("[data-coupe]").length };
  });
  if (process.env.BERLIOZ_SABOTAGE === "bord") await page.route("**/v2/bord.ts*", async (r) => {
    const rep = await r.fetch();
    await r.fulfill({ response: rep, body: (await rep.text()).replace("cache(width)", "0") });
  });
  await page.setViewportSize({ width: 1280, height: 820 });
  for (const cas of ["", "=sans-principal"]) {
    await page.evaluate(() => localStorage.clear());
    await page.goto(`${BASE}/v2.html?exemple${cas}`);
    await page.locator('[data-agent="shop-5"] button').first().click();
    await page.waitForTimeout(700);
    const une = await coupes();
    check(une.lus > 20 && une.coupes.length === 0 && une.etats === "reduits", `à l'ouverture (1280 px)${cas}, rien n'est coupé à gauche de la fiche, sur ${une.lus} textes lus ${une.coupes.join(" | ")}`);
  }
  const carres = await page.locator("[data-agent]").evaluateAll((l) => l.map((e) => {
    const p = e.querySelector(".v2-puce"), c = p.querySelector("[aria-hidden]"), s = c ? getComputedStyle(c) : getComputedStyle(p, "::before");
    return { nom: e.dataset.agent, mot: document.getElementById(e.querySelector("button").getAttribute("aria-describedby")).textContent.trim(), cote: s.width, dessin: [s.backgroundColor, s.borderTopWidth, s.borderTopColor].join() };
  }));
  const dessinDe = (nom) => carres.find((c) => c.nom === nom)?.dessin;
  check(carres.length === 7 && carres.every((c) => c.cote === "11px" && c.mot) && new Set(["website-2", "report-1", "app-1", "work-3"].map(dessinDe)).size === 4 && dessinDe("website-2").startsWith("rgb(255, 74, 0)"), `l'état se réduit à son carré, un dessin par état, et se dit encore : ${carres.map((c) => `${c.nom} ${c.mot}`).join(", ")}`);
  await page.locator("[data-fermer]").click();
  await page.locator(".v2-dock").waitFor({ state: "detached" });
  check((await page.locator("main [data-coupe], [data-etats], [data-bord]").count()) === 0, "la fiche fermée, tout revient");
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const nom of ["shop-5", "website-2"]) await page.locator(`[data-agent="${nom}"] button`).first().click({ position: { x: 60, y: 20 } });
  await page.waitForTimeout(700);
  const deux = await coupes();
  check(deux.coupes.length === 0 && deux.etats === "caches", `à 1440 px avec deux fiches, rien de coupé non plus ${deux.coupes.join(" | ")}`);
  check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" | ")}`);
} finally {
  await s.close();
}
done();
