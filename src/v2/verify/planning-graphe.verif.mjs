// Vérifie le planning et le graphe sur les données d'exemple : le dessin et les gestes,
// jamais le service. Lancer `pnpm dev:v2` d'abord, puis
// `VERIFY_KIT=<dossier du harnais> node src/v2/verify/planning-graphe.verif.mjs`.
// Falsification : `BERLIOZ_SABOTAGE=traits` met tous les traits en tirets ; `BERLIOZ_SABOTAGE=etat` remplit « Interrupted ».
import { BASE, launchPage, makeCheck } from "./kit.mjs";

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
  await page.goto(`${BASE}/v2.html?exemple`);
  await page.waitForSelector("[data-agent]");

  await allerA("planning");
  const lignes = await page.locator("[data-planning]").evaluateAll((l) => l.map((e) => e.dataset.planning));
  check(lignes.join() === "website-2,report-1,app-1,shop-5,work-3", `une ligne par mission ouverte : ${lignes.join(", ")}`);
  const cases = await page.locator('[data-planning="shop-5"] [data-colonne]').evaluateAll((l) => l.map((e) => `${e.dataset.colonne}:${e.querySelectorAll(".v2-carte-tache").length}`));
  check(cases.join() === "a-faire:3,en-cours:1,t-attend:0,fait:0", `les tâches dans leur colonne : ${cases.join(", ")}`);
  for (const largeur of [1440, 1180, 1024]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    const deborde = async () => page.locator("[data-surface=planning]").evaluate((m) =>
      [...m.querySelectorAll('[role="cell"], [role="rowheader"]')].filter((c) => [...c.querySelectorAll("*")].some((e) => e.getBoundingClientRect().right > c.getBoundingClientRect().right + 1)).map((c) => c.innerText));
    check((await deborde()).length === 0, `à ${largeur} px, rien ne déborde de sa colonne ${(await deborde()).join(" | ")}`);
    await page.locator('[data-planning="website-2"] [data-colonne="t-attend"] button').click();
    check((await page.getByRole("tab", { selected: true }).innerText()).toLowerCase() === "mission", `à ${largeur} px, une tâche ouvre la mission de son agent`);
    await page.waitForTimeout(400);
    check((await deborde()).length === 0, `à ${largeur} px, fiche ouverte, rien ne déborde ${(await deborde()).join(" | ")}`);
    await page.locator("[data-fermer]").click();
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  await allerA("graphe");
  await page.waitForSelector("[data-carte]");
  const cartes = await page.locator("[data-carte]").evaluateAll((l) => l.map((e) => e.dataset.carte));
  check(cartes.length === 7 && !cartes.includes("report-1"), `les sept agents allumés, pas l'interrompu : ${cartes.join(", ")}`);
  const traits = await page.locator("[data-trait]").evaluateAll((l) => l.map((e) => e.dataset.trait).sort());
  check(traits.join() === "main-agent>app-1,main-agent>shop-5,main-agent>website-2,main-agent>work-3,shop-5>shop-5.designer-1,shop-5>shop-5.reviewer-1", `traits : ${traits.join(", ")}`);
  await page.waitForTimeout(800);
  check((await page.locator("[data-carre]").count()) === 0, "sans message, aucun carré");
  await message("shop-5.designer-1", "main-agent", true);
  await page.waitForTimeout(300);
  check((await page.locator("[data-carre], [data-plein]").count()) === 0, "un message refusé ne fait rien passer");
  await message("shop-5.designer-1", "shop-5");
  await page.locator("[data-carre]").waitFor();
  const depart = await boite("[data-carre]");
  await page.waitForTimeout(1200);
  const plusTard = await boite("[data-carre]");
  const [enfant, parent] = [await boite(carte("shop-5.designer-1")), await boite(carte("shop-5"))];
  check(plusTard.y < depart.y && plusTard.y > parent.y && depart.y < enfant.b, "le carré remonte de l'équipier vers son agent");
  await page.locator("[data-carre]").waitFor({ state: "detached" });
  check((await page.locator("[data-plein]").getAttribute("data-trait")) === "shop-5>shop-5.designer-1", "puis le trait reste plein, lui seul");

  const avant = { u: await boite(carte("app-1")), j: await boite(carte("main-agent")), b: await boite(carte("shop-5")), c: await boite(carte("shop-5.designer-1")) };
  await page.mouse.move(avant.b.x + 20, avant.b.y + 10);
  await page.mouse.down();
  await page.mouse.move(avant.b.x + 90, avant.b.y + 60, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  const apres = { u: await boite(carte("app-1")), b: await boite(carte("shop-5")), c: await boite(carte("shop-5.designer-1")) };
  check(Math.abs(apres.b.x - avant.b.x - 70) <= 10 && Math.abs(apres.b.y - avant.b.y - 50) <= 10, "une carte se pose à la main");
  check(apres.u.x === avant.u.x && apres.u.y === avant.u.y, "sans déplacer les autres");
  check(Math.abs(apres.c.x - avant.c.x - (apres.b.x - avant.b.x)) < 1, "ses équipiers la suivent");
  check((await page.locator("[data-fiche]").count()) === 0, "et la déplacer n'ouvre pas sa fiche");
  await allerA("accueil");
  await allerA("graphe");
  await page.waitForSelector(carte("shop-5"));
  const revenu = { b: await boite(carte("shop-5")), j: await boite(carte("main-agent")) };
  check(Math.abs(revenu.b.x - revenu.j.x - (apres.b.x - avant.j.x)) < 2, "elle garde sa place quand on change de page");

  // Une carte que la fiche cacherait : la vue glisse juste assez, et revient. Les cartes gardent leurs places entre elles.
  const tout = () => page.locator("[data-carte]").evaluateAll((l) => l.map((e) => { const b = e.getBoundingClientRect(); return [e.dataset.carte, Math.round(b.x), Math.round(b.y), Math.round(b.width)]; }));
  const repos = await tout();
  const [aGauche, aDroite] = [repos.reduce((a, b) => (b[1] < a[1] ? b : a)), repos.reduce((a, b) => (b[1] > a[1] ? b : a))];
  const ouverte = async (nom) => { await page.locator(carte(nom)).click(); await page.locator(`[data-fiche="${nom}"] .xterm-rows`).waitFor(); await page.waitForTimeout(500); return { cartes: await tout(), bord: (await boite(".v2-dock")).x, lue: await boite(carte(nom)) }; };
  const g = await ouverte(aGauche[0]);
  check(g.lue.d <= g.bord && JSON.stringify(g.cartes) === JSON.stringify(repos), `une carte déjà visible : rien ne bouge (${aGauche[0]})`);
  await page.locator("[data-fermer]").click();
  const d = await ouverte(aDroite[0]);
  const ecarts = new Set(d.cartes.map(([, x, y, l], i) => [repos[i][1] - x, repos[i][2] - y, repos[i][3] - l].join()));
  check(aDroite[1] + aDroite[3] > d.bord && d.lue.d <= d.bord && d.bord - d.lue.d < 20 && ecarts.size === 1, `une carte sous la fiche : la vue glisse d'un bloc, juste assez (${aDroite[0]}, ${[...ecarts]})`);
  check((await page.locator("[data-lue]").count()) === 1 && (await page.locator(`${carte(aDroite[0])}[data-lue]`).count()) === 1, "sa carte est marquée, et elle seule");
  await page.locator("[data-fermer]").click();
  await page.waitForTimeout(300);
  check(JSON.stringify(await tout()) === JSON.stringify(repos), "fiche fermée, la vue revient à sa place");

  // Une vue réglée à la main d'abord : elle ne doit pas cacher la carte lue, fiche ouverte.
  const fond = await boite("[data-surface=graphe]");
  await page.mouse.move(fond.x + 20, fond.y + 20);
  await page.mouse.down();
  await page.mouse.move(fond.x + 120, fond.y + 60, { steps: 5 });
  await page.mouse.up();
  await page.locator('[data-action="recentrer"]').waitFor();
  const maquettiste = await boite(carte("shop-5.designer-1"));
  await page.mouse.click(maquettiste.x - 12, (maquettiste.y + maquettiste.b) / 2);
  await page.getByText("Between shop-5.designer-1 and shop-5").waitFor();
  await page.locator("[data-courrier]").first().waitFor();
  check((await page.locator("[data-courrier]").count()) === 3 && (await page.locator("[data-refuse]").count()) === 0, "un clic sur un trait ouvre le courrier entre les deux, et lui seul");
  await page.waitForTimeout(500);
  const [c, m] = [await boite(carte("shop-5.designer-1")), await boite("[data-surface=graphe]")];
  check(c.x >= m.x && c.d <= m.d && c.d - c.x > 145, `fiche ouverte, la carte lue reste en vue et lisible (${Math.round(c.d - c.x)} px)`);
  await page.locator("[data-fermer]").click();
  await page.locator(carte("website-2")).click();
  await page.locator('[data-fiche="website-2"] .xterm-rows').waitFor();
  check(true, "un clic sur une carte ouvre sa fiche, sur son terminal");

  // Un état a le même dessin sur l'accueil et sur le planning ; qui dépend de qui ne ressemble pas à qui a écrit à qui.
  await page.goto("about:blank");
  await page.goto(`${BASE}/v2.html?exemple=persistants`);
  await page.waitForSelector("[data-agent]");
  const sabotages = { traits: ".v2-graphe-traits .rk-graphe-fil { stroke-dasharray: 5 6 !important; }", etat: ".v2-planning-agent .v2-puce { background: var(--rk-accent) !important; }" };
  if (process.env.BERLIOZ_SABOTAGE in sabotages) await page.addStyleTag({ content: sabotages[process.env.BERLIOZ_SABOTAGE] });
  const dessin = (ou) => page.locator(`${ou} .v2-puce[data-etat="interrompu"]`).first().evaluate((e) => { const c = getComputedStyle(e); return [c.backgroundColor, c.borderTopColor, c.color].join(" "); });
  const accueil = await dessin(".v2-ligne");
  await allerA("planning");
  const planning = await dessin(".v2-planning-agent");
  check(planning === accueil && planning.startsWith("rgba(0, 0, 0, 0)"), `« Interrupted » en contour, comme sur l'accueil : ${planning}`);
  await allerA("graphe");
  await page.locator("[data-trait][data-libre]").first().waitFor();
  const tirets = (sel) => page.locator(`${sel} .rk-graphe-fil`).evaluateAll((l) => l.map((e) => getComputedStyle(e).strokeDasharray !== "none"));
  const [libres, liens] = [await tirets("[data-libre]"), await tirets("[data-trait]:not([data-libre])")];
  check(libres.length > 0 && libres.every(Boolean) && liens.length > 0 && !liens.some(Boolean), `en tirets ce qui s'est écrit (${libres.length}), plein ce qui dépend (${liens.length})`);
  check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" | ")}`);
} finally {
  await s.close();
}
done();
