// Tout au clavier, sur les données d'exemple : chaque écran se parcourt à Tab, le focus se
// voit, revient où il était, Échap renonce, et on sort du terminal. Lancer `pnpm dev:v2`
// d'abord, puis `VERIFY_KIT=<dossier du harnais> node src/v2/verify/clavier.verif.mjs`.
import { BASE, launchPage, makeCheck } from "./kit.mjs";

const { check, done } = makeCheck();
const s = await launchPage({ device: "desktop" });
const { page } = s;
// Une page entière se recharge à chaque étape : machine chargée, cinq secondes n'y suffisaient pas toujours.
page.setDefaultTimeout(15000);
await page.setViewportSize({ width: 1440, height: 900 });
const appuyer = async (...l) => { for (const k of l) { await page.keyboard.press(k); await page.waitForTimeout(90); } };
const focus = (sel) => page.locator(sel).first().focus();
/** L'élément qui a le focus est-il celui-ci ? */
const tient = async (sel) => page.evaluate((q) => !!document.activeElement?.closest(q) && document.activeElement !== document.body, sel);
const ou = () => page.evaluate(() => { const e = document.activeElement; return `${e.tagName} ${e.getAttribute("aria-label") ?? e.textContent.trim().slice(0, 40)}`; });
const verifier = async (sel, quoi) => check(await tient(sel), `${quoi} (${await ou()})`);
const annonce = () => page.locator("[data-annonce]").textContent();
/** Tab d'un bout à l'autre : sans nom, ou sans rien qui montre le focus. */
async function parcourir() {
  // Falsification : sans contour, le parcours doit rougir.
  if (process.env.BERLIOZ_SABOTAGE === "sans-contour") await page.addStyleTag({ content: "*, *::after { outline: none !important; }" });
  await page.evaluate(() => { document.activeElement?.blur(); window.passes = new Set(); });
  const fautes = new Set();
  let vus = 0;
  for (let i = 0; i < 160; i++) {
    await page.keyboard.press("Tab");
    const r = await page.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      if (window.passes.has(e)) return null;
      window.passes.add(e);
      const nom = e.getAttribute("aria-label") || (e.getAttribute("aria-labelledby") ?? "").split(" ").map((i) => document.getElementById(i)?.textContent).join("") || e.textContent.trim() || e.labels?.[0]?.textContent || e.title;
      const c = (x, ps) => { const v = getComputedStyle(x, ps); return [v.outlineStyle, v.outlineWidth, v.borderColor, v.borderBottomWidth, v.stroke, v.strokeWidth, v.backgroundColor].join(); };
      const tous = () => [e, ...e.querySelectorAll("*")].flatMap((x) => [c(x), c(x, "::after")]).join("|");
      const avec = tous();
      const terminal = !!e.closest(".v2-terminal");
      e.blur();
      const sans = tous();
      e.focus({ focusVisible: true, preventScroll: true });
      const b = e.getBoundingClientRect();
      return { qui: `${e.tagName} « ${nom.trim().slice(0, 50)} »`, sansNom: !/[\p{L}\p{N}]/u.test(nom), invisible: !terminal && avec === sans, hors: b.bottom < 0 || b.top > innerHeight, terminal };
    });
    if (!r) break;
    vus++;
    if (r.sansNom) fautes.add(`${r.qui} sans nom`);
    if (r.invisible) fautes.add(`${r.qui} focus invisible`);
    if (r.hors) fautes.add(`${r.qui} hors de vue`);
    if (r.terminal) await page.keyboard.press("F6");
  }
  return { vus, fautes: [...fautes] };
}
try {
  for (const [ancre, attendu] of [["", 20], ["planning", 12], ["graphe", 10], ["projets", 8], ["projets/shop", 20], ["reglages", 15], ["reglages/automatisations", 15], ["reglages/comptes", 9]]) {
    await page.goto(`${BASE}/v2.html?exemple#${ancre}`);
    await page.reload();
    await page.locator("main").waitFor();
    await page.waitForTimeout(700);
    const { vus, fautes } = await parcourir();
    check(vus >= attendu && fautes.length === 0, `${ancre || "accueil"} : ${vus} arrêts à Tab, tous nommés et visibles ${fautes.join(" ; ")}`);
  }

  await page.goto(`${BASE}/v2.html?exemple`);
  await page.reload();
  await page.waitForSelector("[data-agent]");
  check((await annonce()) === "", "rien n'est annoncé à l'ouverture");
  const ligne = '[data-agent="shop-5"] button';
  await focus(ligne);
  await appuyer("Enter");
  await page.locator('[data-fiche="shop-5"] .xterm-rows').waitFor();
  await page.waitForTimeout(300);
  await verifier(".v2-terminal", "ouvrir un agent mène dans son terminal");
  await appuyer("Tab");
  await verifier(".v2-terminal", "le terminal garde Tab");
  await appuyer("Escape");
  await verifier(".v2-terminal", "et Échap");
  await appuyer("F6");
  await verifier('[role="tab"][aria-selected="true"]', "F6 en sort, sur l'onglet lu");
  // Ce que la fiche cache ne prend pas le focus. Falsification : BERLIOZ_SABOTAGE=cache.
  if (process.env.BERLIOZ_SABOTAGE === "cache") await page.evaluate(() => { Element.prototype.setAttribute = new Proxy(Element.prototype.setAttribute, { apply: (f, e, a) => a[0] !== "inert" && Reflect.apply(f, e, a) }); });
  await focus('[data-page="reglages"]');
  const inertes = () => page.locator("main [inert]").count();
  const dAvance = await inertes();
  const dessous = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const r = await page.evaluate(() => { const e = document.activeElement; return { dans: !!e.closest("main"), fiche: !!e.closest(".v2-dock"), cache: !!e.closest("main") && e.getBoundingClientRect().left >= document.querySelector(".v2-dock").getBoundingClientRect().left }; });
    if (r.fiche) break;
    if (r.dans) dessous.push(r.cache);
  }
  await page.waitForTimeout(60);
  check(dessous.length >= 8 && !dessous.includes(true) && (await inertes()) === dAvance, `fiche ouverte, Tab passe ce qu'elle cache (${dessous.length} arrêts, ${dessous.filter(Boolean).length} cachés)`);
  await focus('[role="tab"][aria-selected="true"]');
  await appuyer("Tab");
  await verifier('[aria-label="context details"]', "Tab saute le terminal, vers le détail du contexte");
  await appuyer("Shift+Tab");
  await verifier('[role="tab"][aria-selected="true"]', "Maj+Tab revient à l'onglet");
  await appuyer("ArrowRight");
  check((await page.getByRole("tab", { selected: true }).innerText()).toLowerCase() === "mission", "la flèche passe à l'onglet Mission");
  await verifier('[role="tab"][aria-selected="true"]', "et le focus le suit");
  await appuyer("ArrowLeft");
  await page.locator(".xterm-rows").waitFor();
  await page.waitForTimeout(300);
  await verifier('[role="tab"][aria-selected="true"]', "repasser sur Terminal aux flèches n'y enferme pas");
  await appuyer("Enter");
  await verifier(".v2-terminal", "Entrée sur l'onglet Terminal y entre");
  await appuyer("F6", "F6");
  await verifier(".v2-terminal", "F6 y ramène");
  await appuyer("F6", "ArrowRight");
  await focus('[data-action="terminer"]');
  await appuyer("Enter", "Escape");
  await verifier('[data-action="terminer"]', "Échap renonce à terminer la mission, le focus revient au bouton");
  const equipiers = page.getByRole("button", { name: /^Teammates ·/ });
  await equipiers.focus();
  await appuyer("Enter", "Tab", "Tab");
  await appuyer("Escape");
  check((await equipiers.getAttribute("aria-expanded")) === "false" && (await equipiers.evaluate((e) => e === document.activeElement)), "Échap replie les équipiers et rend le focus");
  await focus("[data-fermer]");
  await appuyer("Enter");
  await verifier(ligne, "fermer la fiche rend le focus à la ligne qui l'a ouverte");

  await focus('[data-agent="main-agent"] button');
  await appuyer("Enter");
  await page.waitForTimeout(400);
  await focus('[data-action="basculer"]');
  await appuyer("Enter", "Escape");
  await verifier('[data-action="basculer"]', "Échap renonce à éteindre l'agent principal");
  check((await page.locator('[data-agent="main-agent"][data-etat="libre"]').count()) === 1, "et il reste allumé");
  await focus("[data-fermer]");
  await appuyer("Enter");
  await focus('[data-agent="report-1"] [data-action="rallumer"]');
  await appuyer("Enter");
  await page.locator('[data-agent="report-1"][data-etat="travaille"]').waitFor();
  await page.waitForTimeout(150);
  await verifier('[data-agent="report-1"]', "rallumé, l'agent garde le focus sur sa ligne");
  await page.getByRole("button", { name: "New note" }).focus();
  await appuyer("Enter", "Escape");
  await verifier('[data-action="nouvelle-note"]', "Échap ferme la note en cours");
  await page.getByRole("button", { name: /^Remove: Order/ }).focus();
  await appuyer("Enter");
  await page.waitForTimeout(150);
  await verifier('[data-action="nouvelle-note"]', "retirer une note ne perd pas le focus");

  await focus('[data-page="graphe"]');
  await appuyer("Enter");
  const carte = '[data-carte="website-2"]';
  await page.locator(carte).waitFor();
  await page.waitForTimeout(400);
  await focus(carte);
  const x = (await page.locator(carte).boundingBox()).x;
  await appuyer("ArrowRight", "ArrowRight");
  await page.waitForTimeout(200);
  check((await page.locator(carte).boundingBox()).x > x + 10 && (await tient(carte)), "une carte se déplace aux flèches");
  await focus("[data-trait]");
  await appuyer("Enter");
  await page.getByText(/^Between /).waitFor();
  await verifier('[role="tab"][aria-selected="true"]', "un trait ouvre le courrier, le focus y va");
  await focus("[data-fermer]");
  await appuyer("Enter");
  await verifier("[data-trait]", "et revient au trait");

  await focus('[data-page="projets"]');
  await appuyer("Enter");
  await page.locator('[data-action="ajouter-projet"]').waitFor();
  await focus('[data-action="ajouter-projet"]');
  await appuyer("Enter");
  await focus('[data-action="parcourir"]');
  await appuyer("Enter");
  await page.locator('[data-dossier="projects"]').waitFor();
  await focus('[data-dossier="projects"]');
  await appuyer("Enter");
  await page.locator('[data-dossier="notebook"]').waitFor();
  await page.waitForTimeout(150);
  await verifier("[data-parcours]", "entrer dans un dossier garde le focus dans la liste");
  await appuyer("Escape");
  await verifier('[data-action="parcourir"]', "Échap referme les dossiers, et eux seuls");
  await appuyer("Escape");
  await verifier('[data-action="ajouter-projet"]', "un second Échap renonce à l'ajout");
  await focus('button[data-projet="shop"]');
  await appuyer("Enter");
  await page.locator('[data-document="README.md"]').waitFor();
  await page.waitForTimeout(150);
  await verifier('[data-action="liste-projets"]', "entrer dans un projet place le focus en tête de sa page");
  await focus('[data-document="README.md"]');
  await appuyer("Enter");
  await page.locator("[data-lecture] pre").waitFor();
  await appuyer("Escape");
  await verifier('[data-document="README.md"]', "un document se ferme par Échap et rend le focus");
  await focus('[data-mission="shop-5"]');
  await appuyer("Enter");
  await page.locator('[data-fiche="shop-5"] .xterm-rows').waitFor();
  await focus('[data-page="accueil"]');
  await appuyer("Enter");
  await focus("[data-fermer]");
  await appuyer("Enter");
  await verifier(ligne, "ouverte depuis une page qu'on a quittée, la fiche rend le focus à la ligne de son agent");
  await focus('[data-page="projets"]');
  await appuyer("Enter");
  await page.locator('button[data-projet="shop"]').waitFor();
  await focus('button[data-projet="shop"]');
  await appuyer("Enter");
  await page.locator('[data-action="liste-projets"]').waitFor();
  await focus('[data-action="liste-projets"]');
  await appuyer("Enter");
  await page.locator('button[data-projet="shop"]').waitFor();
  await page.waitForTimeout(150);
  await verifier('button[data-projet="shop"]', "revenir à la liste rend le focus au projet quitté");

  await page.goto(`${BASE}/v2.html?exemple#reglages`);
  await page.reload();
  await page.locator("[data-lien]").first().waitFor();
  const nom = await page.locator("[data-lien]").first().getAttribute("data-lien");
  await page.getByRole("button", { name: `Move down ${nom}` }).focus();
  await appuyer("Enter");
  await page.waitForTimeout(150);
  await verifier(`[data-lien="${nom}"]`, "un lien déplacé garde le focus");
  await focus('[data-onglet="automatisations"]');
  await appuyer("Enter");
  const une = '[data-automatisation="dependencies"]';
  await page.locator(une).waitFor();
  await focus(`${une} [data-action="supprimer"]`);
  await appuyer("Enter");
  check((await ou())=== "BUTTON no", "supprimer pose le focus sur « non »");
  await appuyer("Escape");
  await verifier(`${une} [data-action="supprimer"]`, "Échap renonce à supprimer");
  await focus(`${une} [data-action="modifier"]`);
  await appuyer("Enter", "Escape");
  await verifier(`${une} [data-action="modifier"]`, "Échap renonce à modifier");
  await focus('[data-champ="phrase"]');
  await page.keyboard.type("every day at 18:00, ask main for the summary");
  await appuyer("Tab", "Enter");
  await page.locator("[data-compris]").waitFor();
  await page.waitForTimeout(150);
  await verifier('[data-action="confirmer"]', "la phrase lue, le focus va à ce que Berlioz a compris");
  await appuyer("Escape");
  await page.waitForTimeout(100);
  await verifier('[data-champ="phrase"]', "Échap revient à la phrase");
  await focus('[data-onglet="comptes"]');
  await appuyer("Enter");
  await focus('[data-branchement="agenda"] [data-action="deconnecter"]');
  await appuyer("Enter", "Escape");
  await verifier('[data-branchement="agenda"] [data-action="deconnecter"]', "Échap renonce à déconnecter");

  await page.goto(`${BASE}/v2.html?exemple`);
  await page.reload();
  await page.waitForSelector("[data-agent]");
  await page.evaluate(() => window.berliozExemple.poserAgent("app-1", { etat: "t-attend", question: "Shall I publish?" }));
  await page.waitForTimeout(150);
  check((await annonce()) === "app-1 is waiting for you. Shall I publish?", `un agent qui t'attend est annoncé (${await annonce()})`);

  await page.goto(`${BASE}/v2.html?exemple=claude-ancien`);
  await page.locator('[data-harnais="ancien"]').waitFor();
  check(/2\.1\.198.*2\.1\.232/.test(await annonce()), "Claude Code trop ancien est annoncé, avec les deux numéros");

  // Un nom de vingt-sept caractères, dans une petite fenêtre.
  await page.goto(`${BASE}/v2.html?exemple=noms-longs`);
  await page.waitForSelector("[data-agent]");
  await page.setViewportSize({ width: 1024, height: 720 });
  for (const long of ["shop-edinburgh-1", "shop-edinburgh-1.reviewer-1"]) {
    await page.locator(`[data-agent="${long}"] button`).first().click();
    const fiche = page.locator(`[data-fiche="${long}"]`);
    await fiche.locator(".xterm-rows").waitFor();
    await page.waitForTimeout(500);
    const m = await fiche.evaluate((f) => {
      const t = f.querySelector(".rk-fiche-tete").getBoundingClientRect();
      const nomLu = f.querySelector(".v2-nom .v2-nom-coupe");
      const fin = nomLu.lastElementChild.getBoundingClientRect();
      const puce = f.querySelector(".rk-fiche-tete [data-etat]").getBoundingClientRect();
      const projet = f.querySelector(".v2-bande dd");
      return { haut: Math.round(t.height), titre: nomLu.title, libre: Math.round(puce.left - fin.right), projet: projet.scrollWidth - projet.clientWidth, sort: f.scrollWidth - f.clientWidth };
    });
    check(m.haut <= 100 && m.titre === long && m.libre >= 0 && m.projet <= 0 && m.sort <= 1, `${long.length} caractères à 1024 : l'en-tête reste sur une ligne, la fin du nom se lit, le projet aussi (${JSON.stringify(m)})`);
  }
  check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" | ")}`);
} finally {
  await s.close();
}
done();
