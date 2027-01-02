// Vérifie la mission dans la fiche sur les données d'exemple : le dessin et les gestes,
// jamais le service. Lancer `pnpm dev:v2` d'abord, puis `VERIFY_KIT=<dossier du harnais> node src/v2/verify/mission.verif.mjs`.
// Falsifications : BERLIOZ_SABOTAGE=bande (la bande dit « In progress » quoi qu'il arrive), francais (la fiche
// arrive avec d'autres titres et d'autres dates que ceux du contrat).
import { BASE, launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
const { page } = s;
page.setDefaultTimeout(5000);
await page.setViewportSize({ width: 1440, height: 900 });
const ouvrir = (nom) => page.locator(`[data-agent="${nom}"] button`).first().click();
const onglet = (nom) => page.getByRole("tab", { name: nom });
const lu = (sel) => page.locator(sel).innerText();
if (process.env.BERLIOZ_SABOTAGE === "bande")
  await page.route("**/v2/mission.ts*", async (r) => {
    const rep = await r.fetch();
    await r.fulfill({ response: rep, body: (await rep.text()).replace("LIBELLE_TACHE[etat]", 'LIBELLE_TACHE["en-cours"]') });
  });
if (process.env.BERLIOZ_SABOTAGE === "francais")
  await page.route("**/v2/exemple/service.ts*", async (r) => {
    const rep = await r.fetch();
    const corps = (await rep.text())
      .replaceAll('"What is left"', '"Ce qui reste"')
      .replace(/return `\$\{d\.getFullYear\(\)\}[^`]*`/, 'return `${n(d.getDate())}/${n(d.getMonth() + 1)} ${n(d.getHours())}h${n(d.getMinutes())}`');
    await r.fulfill({ response: rep, body: corps });
  });
try {
  await page.goto(`${BASE}/v2.html?exemple`);
  await page.waitForSelector("[data-agent]");

  const chevauche = await page.locator('[data-agent="report-1"]').evaluate((e) => {
    const puce = e.querySelector("[data-etat]").getBoundingClientRect();
    return e.querySelector('[data-action="rallumer"]').getBoundingClientRect().left - puce.right;
  });
  check(chevauche >= 8, `mission interrompue : Rallumer à ${Math.round(chevauche)} px de l'état`);
  await page.locator('[data-agent="report-1"] [data-action="rallumer"]').click();
  await page.locator('[data-agent="report-1"][data-etat="demarre"]').waitFor();
  await page.locator('[data-agent="report-1"][data-etat="travaille"]').waitFor();
  check(true, "Rallumer depuis l'accueil relance l'agent, qui reprend son tour");

  await ouvrir("shop-5");
  check(/Cart page[\s\S]*Address and delivery/.test(await lu(".v2-bande")), "la bande dit la tâche en cours et la suivante");
  await onglet("Mission").click();
  const taches = await page.locator("[data-tache]").evaluateAll((l) => l.map((e) => e.dataset.tache));
  check(taches.join() === "fait,fait,en-cours,a-faire,a-faire,a-faire", `tâches : ${taches.join(", ")}`);
  check(/2 of 6 done/.test((await page.getByRole("region", { name: "Tasks" }).locator("header").innerText()).replace(/\s+/g, " ")) && (await page.locator("[data-segment]").evaluateAll((l) => l.map((e) => e.dataset.segment))).join() === taches.join(), "le titre les compte, avec une case par tâche dans le même ordre");
  const moments = await page.getByRole("region", { name: "Log" }).locator(".v2-quand").allTextContents();
  check(moments.length === 3 && moments.every((m) => /^(\d{1,2} [A-Z][a-z]{2} )?\d\d:\d\d$/.test(m)), `le journal dit l'heure à part : ${moments.join(", ")}`);
  check((await page.locator(".v2-bloc").count()) === 6, "les six blocs, et rien sur des coupures quand il n'y en a pas");

  check(/^Opened .*, by you\n?.*shop/.test(await lu(".v2-faits")), `l'heure d'ouverture et le dossier, sur une ligne : ${await lu(".v2-faits")}`);

  const equipiers = page.getByRole("button", { name: /^Teammates ·/ });
  await equipiers.click();
  check(await page.getByRole("button", { name: "Add a teammate" }).isDisabled(), "sans rôle, pas d'équipier");
  await page.getByLabel("Role of the teammate").fill("tester");
  await page.keyboard.press("Enter");
  await page.locator('[data-agent="shop-5.tester-1"][data-sous]').waitFor();
  check(/· 3/.test(await equipiers.innerText()), "l'équipier allumé apparaît sous son agent et dans le compte");
  await equipiers.click();

  await ouvrir("website-2");
  await onglet("Mission").click();
  await page.locator('[data-tache="t-attend"]').waitFor();
  const redite = await page.locator(".v2-panneau").evaluate((e) => ({ fonds: [...e.querySelectorAll("p, li")].filter((x) => getComputedStyle(x).backgroundColor === getComputedStyle(document.querySelector('.rk-fiche-tete [data-etat="t-attend"]')).backgroundColor).length, mot: e.querySelector('[data-tache="t-attend"] .v2-tache-etat').getBoundingClientRect().width }));
  const bande = (await page.locator(".v2-bande > div").nth(1).locator("dt, dd").allTextContents()).map((t) => t.trim());
  await page.locator('[data-page="planning"]').click();
  const rangee = await page.locator("[data-colonne]").filter({ hasText: bande[1] }).first().getAttribute("data-titre");
  check(bande[1] === "Read the home page" && bande[0] === rangee && rangee === "Waiting for you", `la bande et le planning rangent la tâche sous le même titre : ${bande[0]}, ${rangee}`);
  await page.locator('[data-page="accueil"]').click();
  check(redite.fonds === 0 && redite.mot <= 1, "la question n'est pas redite dans l'onglet Mission ; la tâche garde sa marque seule");

  await ouvrir("shop-5.designer-1");
  check(/cart mockup/.test(await lu(".v2-bande")), "la fiche d'un équipier dit son rôle");
  check((await onglet("Mission").count()) === 0, "et n'a pas d'onglet Mission");
  await onglet("Messages").click();
  check((await page.locator("[data-courrier][data-refuse]").count()) === 1, "un refus se voit comme tel");
  check((await page.locator("[data-courrier][data-pas-parti]").innerText()).includes("Not delivered"), "un message accepté mais pas arrivé se voit comme tel");

  await ouvrir("shop-5");
  await onglet("Mission").click();
  await page.locator('[data-action="terminer"]').click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.waitForTimeout(1800);
  check((await page.locator('[data-agent="shop-5"]').count()) === 1, "Annuler ne termine rien");
  await page.locator('[data-action="terminer"]').click();
  await page.locator('[data-action="confirmer-fin"]').click();
  await page.getByText("is writing its report").waitFor();
  const puces = await page.locator('[data-fiche="shop-5"] .rk-fiche-tete .v2-puce, [data-agent="shop-5"] .v2-puce').evaluateAll((l) => l.map((e) => [e.innerText.trim().toLowerCase(), e.className.includes("alerte")].join()));
  check(puces.join(" ") === "finishing,false finishing,false", `en clôture, la ligne et l'en-tête le disent, sans orange : ${puces.join(" ")}`);
  check(await page.locator('[data-fiche="shop-5"] [data-action="basculer"]').isEnabled(), "« Turn off » reste disponible");
  await page.locator('[data-agent="shop-5"]').waitFor({ state: "detached" });
  check((await page.locator('[data-agent^="shop-5"]').count()) === 0, "terminée : l'agent et ses équipiers quittent l'accueil");
  const titres = await page.locator(".v2-rendu dt").allTextContents();
  check(titres.join() === "What you wanted,What is done,What is left,Difficulties,Rules to review" && /Payment/.test(await lu(".v2-rendu")), `le compte rendu reste lisible dans la fiche : ${titres.join(", ")}`);

  await ouvrir("main-agent");
  check((await page.locator("[data-ouverte]").count()) === 3, "missions ouvertes du principal : trois lignes d'abord");
  await page.getByRole("button", { name: "1 more" }).click();
  const ouvertes = await page.locator("[data-ouverte]").evaluateAll((l) => l.map((e) => e.dataset.ouverte));
  check(ouvertes.join() === "website-2,app-1,report-1,work-3", `missions ouvertes chez le principal : ${ouvertes.join(", ")}`);
  const basculer = page.locator('[data-fiche="main-agent"] [data-action="basculer"]');
  await basculer.click();
  check(await page.locator('[data-agent="main-agent"][data-etat="libre"]').isVisible(), "éteindre le principal demande une confirmation");
  await basculer.click();
  await page.locator('[data-agent="main-agent"][data-etat="eteint"]').waitFor();
  check(true, "confirmé, il s'éteint et reste en tête");
  await page.addInitScript(() => {
    window.berliozDepart = { missions: (m, _, { il_y_a }) => { m["shop-5"].faits.coupures = [{ heure: il_y_a(9), reprise: il_y_a(6) }, { heure: null, reprise: null }]; return m; } };
  });
  await page.goto(`${BASE}/v2.html?exemple`);
  await page.locator('[data-agent="shop-5"] button').first().click();
  await onglet("Mission").click();
  const coupures = await page.locator(".v2-coupures li").allInnerTexts();
  check(coupures.length === 2 && /^Service stopped .*\d\d:\d\d, resumed .*\d\d:\d\d\.$/.test(coupures[0]) && coupures[1] === "Service stopped at an unknown time.", `les coupures notées par Berlioz : ${coupures.join(" | ")}`);
  check((await page.getByRole("region", { name: "Log" }).locator("li").count()) === 3, "le journal de l'agent reste tel quel");
  check((await page.locator("[data-fiche] [data-etat]").first().textContent()) === "Working", "un agent qui attend son équipier travaille");
  await page.locator('[data-attend="shop-5.reviewer-1"] button').click();
  await page.locator('[data-fiche="shop-5.reviewer-1"]').waitFor();
  check(true, "sa fiche dit qui il attend, et y mène");
  check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" | ")}`);

  // En clôture, le même mot partout où l'état de l'agent se lit, sans orange.
  const autre = await page.context().newPage();
  autre.setDefaultTimeout(8000);
  await autre.setViewportSize({ width: 1440, height: 900 });
  await autre.addInitScript(() => {
    localStorage.clear();
    window.berliozDepart = { missions: (m) => ((m["shop-5"].faits.etat = "en-cloture"), m) };
  });
  const dit = async (selecteur) => {
    const puce = autre.locator(`${selecteur} .v2-puce`).first();
    await puce.waitFor();
    return puce.evaluate((e) => `${e.innerText.trim().toLowerCase()}${e.className.includes("alerte") ? " en orange" : ""}`);
  };
  await autre.goto(`${BASE}/v2.html?exemple`);
  await autre.locator('[data-agent="main-agent"] button').first().click();
  await autre.getByRole("button", { name: /^\d+ more$/ }).click();
  const mots = [await dit('[data-ouverte="shop-5"]')];
  await autre.locator('[data-page="graphe"]').click();
  mots.push(await dit('[data-carte="shop-5"]'));
  await autre.locator('[data-page="projets"]').click();
  await autre.locator('button[data-projet="shop"]').click();
  mots.push(await dit('[data-mission="shop-5"]'));
  check(mots.join() === "finishing,finishing,finishing", `en clôture, chez le principal, au graphe et sur la page du projet : ${mots.join(", ")}`);
  await autre.close();

  // Une mission close où l'agent n'a rien écrit : rien n'y promet une suite.
  const vide = await page.context().newPage();
  vide.setDefaultTimeout(8000);
  await vide.addInitScript(() => {
    localStorage.clear();
    window.berliozDepart = { missions: (m) => (Object.assign(m["shop-4"].sections, { objectif: "", compte_rendu: {}, journal: ["2026-12-28: first choice", "2026-12-28: second choice"] }), m) };
  });
  await vide.goto(`${BASE}/v2.html?exemple#projets/shop`);
  await vide.locator('[data-passee="shop-4"]').click();
  const dits = await Promise.all(["Goal", "Final report"].map((nom) => vide.getByRole("region", { name: nom }).locator(".v2-rien").innerText()));
  const journal = await vide.getByRole("region", { name: "Log" }).locator("li").evaluateAll((l) => l.map((e) => [...e.children].map((x) => x.textContent).join("|")));
  check(journal.join() === "28 Dec|first choice,28 Dec|second choice", `un journal sans heure dit le jour à part : ${journal.join(", ")}`);
  check(dits.join(" ") === "No goal written. No report written.", `mission close sans objectif ni compte rendu : ${dits.join(" ")}`);
} finally {
  await s.close();
}
done();
