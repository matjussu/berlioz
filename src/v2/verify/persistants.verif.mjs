// Les agents que l'utilisateur garde : les deux choix, le dossier regardé avant d'ouvrir, le nom, le
// retrait, les alertes. Données d'exemple : rien ici ne dit que le vrai service marche.
// Sabotages : BERLIOZ_SABOTAGE=session (la session trouvée n'est pas dite), BERLIOZ_SABOTAGE=clavier (le
// terminal prend le clavier pendant qu'on écrit un nom). Chacun doit faire échouer le scénario.
import { BASE, launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
const { page } = s;
const sabotage = process.env.BERLIOZ_SABOTAGE;
page.setDefaultTimeout(10_000);
// Sur les données d'exemple, la page ne cherche pas le vrai service, qu'il soit là ou non.
const cherche = [];
page.on("request", (r) => /__berlioz|127\.0\.0\.1/.test(r.url()) && cherche.push(r.url()));
const agent = (nom) => page.locator(`[data-agent="${nom}"]`);
const texte = (selecteur) => page.locator(selecteur).innerText();
const envoyer = () => page.locator('[data-creer] button[type="submit"]').click();
const visible = async (l) => {
  const b = await l.boundingBox();
  return !!b && b.y >= 0 && b.y + b.height <= page.viewportSize().height;
};
try {
  await page.addInitScript(() => {
    window.berliozDepart = { examen: (e) => ({ ...e, sessions: window.berliozSession ? [{ nom: "research", depuis: null }] : [] }) };
  });
  await page.goto(`${BASE}/v2.html?exemple=persistants`);
  await agent("personal").waitFor();

  const eteint = agent("personal");
  check((await page.locator("[data-agent]").last().getAttribute("data-agent")) === "personal", "un agent gardé, éteint, ferme la liste");
  check((await agent("shop-5").locator("[data-projet]").innerText()) === "shop", "le projet se lit à côté du nom");
  check((await agent("work-3").locator("[data-projet], [data-permanent]").count()) === 0, "un agent de travail sans projet n'a rien à cet endroit");
  const permanents = () => page.locator("[data-agent]:has([data-permanent])").evaluateAll((l) => l.map((e) => e.dataset.agent).sort().join());
  check((await permanents()) === "communication,main-agent,personal,production", `« permanent » sur le principal et les agents gardés, même éteints, et sur eux seuls (${await permanents()})`);
  /** La mention est entière, et à droite du nom ou dessous, jamais dessus. */
  const entieres = () => page.locator("[data-permanent]").evaluateAll((l) => l.every((e) => {
    const [m, n, t] = [e, e.previousElementSibling, e.parentElement].map((x) => x.getBoundingClientRect());
    return m.width > 0 && e.scrollWidth <= e.clientWidth + 1 && m.right <= t.right + 1 && (m.left >= n.right || m.top >= n.bottom - 2);
  }));
  check(await entieres(), "la mention se lit entière");
  await eteint.locator('[data-action="rallumer"]').click();
  await page.locator('[data-agent="personal"]:not([data-etat="eteint"])').waitFor();
  check(true, "« Turn on » le rallume");

  // Les deux choix.
  const lancer = page.locator('[data-action="ouvrir-agent"]');
  await lancer.click();
  check((await page.evaluate(() => document.activeElement.dataset.action)) === "lancer-mission", "« Launch an agent » montre deux choix, le clavier sur le premier");
  await page.keyboard.press("Escape");
  check((await page.locator("[data-lancer]").count()) === 0 && (await lancer.evaluate((e) => e === document.activeElement)), "Échap renonce et rend le clavier au bouton");
  const avant = await page.locator("[data-agent]").count();
  await lancer.click();
  await page.locator('[data-action="lancer-mission"]').click();
  await page.locator('[data-fiche^="work-"]').waitFor();
  check((await page.locator("[data-agent]").count()) === avant + 1 && (await page.locator("[data-lancer]").count()) === 0, "le premier ouvre un agent tout de suite");
  // Sa fiche passe par-dessus « Launch an agent ».
  await page.locator("[data-fermer]").click();

  // Un dossier existant : on regarde, et une session trouvée arrête tout.
  await lancer.click();
  await page.locator('[data-action="lancer-persistant"]').click();
  check(await page.locator('[data-creer] button[type="submit"]').isDisabled(), "sans nom, rien ne se crée");
  await page.locator('[data-champ="nom"] input').fill("Research");
  await page.locator('[data-action="dossier-existant"]').click();
  await page.locator('[data-champ="dossier"] input').fill("/home/example/agents/production");
  await envoyer();
  check(/Production already works/.test(await texte('[data-examen="refus"]')) && (await page.locator('[data-action="ouvrir-persistant"]').count()) === 0, "un dossier déjà pris se dit, et ne s'ouvre pas");
  await page.locator('[data-action="autre-dossier"]').click();
  check((await page.locator('[data-champ="nom"] input').inputValue()) === "Research", "« Back » garde ce qui était écrit");
  await page.locator('[data-champ="dossier"] input').fill("/home/example/agents/research");
  await page.evaluate((dite) => (window.berliozSession = dite), sabotage !== "session");
  await envoyer();
  await page.locator("[data-examen]").waitFor();
  check((await page.locator('[data-examen="ouverte"]').count()) === 1 && (await page.locator('[data-action="ouvrir-persistant"]').count()) === 0, "une session trouvée : on demande de la fermer, sans bouton pour ouvrir");
  await page.evaluate(() => (window.berliozSession = false));
  await page.locator('[data-action="reexaminer"]').click({ timeout: 3000 }).catch(() => {});
  const vu = await texte('[data-examen="libre"]');
  check(["CLAUDE.md", "settings.json", "calendar", "design-tools", "starts from scratch", "not carried over"].every((m) => vu.includes(m)), "fermée, on lit ce que l'agent va charger");
  const ouvrir = page.locator('[data-action="ouvrir-persistant"]');
  check(await ouvrir.isDisabled(), "une liste vide ne suffit pas : il faut confirmer");
  await page.locator(".v2-coche input").check();
  // Elle s'ouvre entre le regard et le clic.
  await page.evaluate(() => (window.berliozSession = true));
  await ouvrir.click();
  await page.locator('[data-examen="ouverte"]').waitFor();
  check((await agent("research").count()) === 0, "une session ouverte entre-temps arrête encore l'ouverture");
  await page.evaluate(() => (window.berliozSession = false));
  await page.locator('[data-action="reexaminer"]').click();
  await page.locator(".v2-coche input").check();
  await ouvrir.click();
  const fiche = page.locator('[data-fiche="research"]');
  await fiche.waitFor();
  check((await fiche.getByRole("tab").allInnerTexts()).map((t) => t.toLowerCase()).join() === "terminal,messages,under the hood" && /~\/agents\/research/.test(await fiche.locator(".v2-bande").innerText()), "ouvert : sa fiche montre son dossier, sans onglet Mission");

  // Le nom. Le terminal s'attache après la fiche, et ne prend pas le clavier.
  if (sabotage === "clavier") await page.evaluate(() => { const vrai = HTMLElement.prototype.focus; setInterval(() => vrai.call(document.querySelector(".xterm-helper-textarea")), 5); });
  await page.locator('[data-action="renommer"]').last().click();
  await page.keyboard.type("Production", { delay: 15 });
  await page.keyboard.press("Enter");
  await page.locator("[data-renommer] .v2-refus").waitFor({ timeout: 3000 }).catch(() => {});
  check((await page.locator("[data-renommer] .v2-refus").count()) === 1, "un nom déjà pris est refusé, la raison sous le champ");
  await page.locator("[data-renommer] input").fill("Studies").catch(() => {});
  await page.keyboard.press("Enter");
  await page.locator("[data-renommer]").waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
  check((await agent("research").locator(".rk-flotte-nom").innerText()).toLowerCase() === "studies", "renommé, la liste suit");

  // Le retrait.
  await fiche.locator('[data-action="retirer"]').click();
  check(/folder is not touched/.test(await fiche.locator(".v2-retrait").innerText()) && (await fiche.getByRole("button", { name: "Cancel" }).evaluate((e) => e === document.activeElement)), "retirer se confirme, et dit que le dossier n'est pas touché");
  await fiche.locator('[data-action="confirmer-retrait"]').click();
  await fiche.waitFor({ state: "detached" });
  check((await agent("research").count()) === 0, "retiré : ni fiche, ni ligne");
  await agent("main-agent").locator("button").first().click();
  for (const width of [1024, 820]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    check(await entieres(), `et à ${width} px, une fiche ouverte`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  check((await page.locator('[data-fiche="main-agent"] [data-action="retirer"]').count()) === 0, "l'agent principal ne se retire pas");

  // Les alertes.
  await page.evaluate(() => window.berliozExemple.boucler("communication", "production", 12));
  await page.locator('[data-action="suivre-alerte"]').click();
  await page.locator('[data-fiche="communication"] .v2-courrier').waitFor();
  check(/Production/.test(await texte('[data-fiche="communication"] .v2-courrier')) && !/shop-5/.test(await texte('[data-fiche="communication"] .v2-courrier')), "l'alerte de boucle mène aux messages de ces deux agents");

  // Une petite fenêtre et un dossier chargé : les boutons restent à portée.
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.addInitScript(() => { window.berliozDepart = { examen: (e) => ({ ...e, greffons: Array.from({ length: 60 }, (_, i) => `plugin-number-${i}`) }) }; localStorage.clear(); });
  await page.reload();
  await lancer.click();
  await page.locator('[data-action="lancer-persistant"]').click();
  await page.locator('[data-champ="nom"] input').fill("Research");
  await page.locator('[data-action="dossier-existant"]').click();
  await page.locator('[data-champ="dossier"] input').fill("/home/example/agents/research");
  await envoyer();
  await page.locator("[data-examen]").waitFor();
  const cache = !(await visible(ouvrir));
  await page.locator(".v2-lancer").hover();
  await page.mouse.wheel(0, 5000);
  await page.waitForTimeout(300);
  check(cache && (await visible(ouvrir)), "un dossier très chargé défile jusqu'à ses boutons");
  check(cherche.length === 0, `le vrai service n'est pas cherché (${cherche.length} demande(s))`);
  check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" | ")}`);
} finally {
  await s.close();
}
done();
