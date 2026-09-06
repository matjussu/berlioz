// VERIFY-KIT lot 2b : mode Edition + Enregistrer + garde de fidelite, sur la VRAIE
// vue Document (harness verify/doc-render, agentHost stubbe, AUCUN 8790). Les checks
// doublent comme FALSIFICATIONS (regle 9). Oracle vision : captures edition, toolbar,
// lecture seule, garde-alerte.
import { startPreview, launchPage, makeCheck, gotoWithRetry, settle } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";
import path from "node:path";
import fs from "node:fs";

const OUT = path.resolve(process.cwd(), "verify/captures");
fs.mkdirSync(OUT, { recursive: true });
const { check, done } = makeCheck();

// Frontmatter EXACT de la fixture edition (doit etre re-prefixe OCTET POUR OCTET).
const FM = "---\ntitle: Document editable\ntags:\n  - lot2b\n---\n";

const srv = await startPreview({
  command: "./node_modules/.bin/vite --config verify/vite.harness.config.mjs --port {port} --strictPort --host 127.0.0.1",
});
console.log("harness servi sur", srv.baseUrl);

const entrerEdition = async (page) => {
  await page.waitForSelector('[data-testid="modifier"]', { timeout: 8000 });
  await page.click('[data-testid="modifier"]');
  await page.waitForSelector('[data-testid="mode-edition"]', { timeout: 5000 });
  await settle(page, { extraMs: 300 });
};

// ===== A. Mode Edition : toolbar presente, modes EXCLUSIFS (aucune surface commentaire) =====
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=edition`, () => !!document.querySelector('[data-testid="modifier"]'));
  await settle(s.page, { extraMs: 400 });
  check((await s.page.locator('[data-testid="modifier"]').count()) === 1, "A: doc editable -> bouton Modifier present");
  check((await s.page.locator('[data-testid="lecture-seule"]').count()) === 0, "A: doc propre -> PAS de bandeau lecture seule");
  await entrerEdition(s.page);
  const outils = ["tb-h1", "tb-h2", "tb-h3", "tb-bold", "tb-italic", "tb-code", "tb-ul", "tb-ol", "tb-lien", "tb-table"];
  let toolbarOk = true;
  for (const t of outils) if ((await s.page.locator(`[data-testid="${t}"]`).count()) !== 1) toolbarOk = false;
  check(toolbarOk, "A: barre d'outils minimale complete (titre/gras/italique/code/liste/lien/tableau)");
  check((await s.page.locator('[data-testid="enregistrer"]').count()) === 1, "A: bouton Enregistrer present");
  check((await s.page.locator('[data-testid="file-remarques"]').count()) === 0, "A: mode Edition -> AUCUNE surface de commentaire (modes exclusifs)");
  check((await s.page.locator('[data-testid="commenter"]').count()) === 0, "A: mode Edition -> aucun bouton Commenter");
  await s.page.screenshot({ path: path.join(OUT, "edition-mode.png") });
  check(s.consoleErrors.length === 0, "A: 0 erreur console" + (s.consoleErrors.length ? " :: " + s.consoleErrors.join(" | ").slice(0, 200) : ""));
  await s.close();
}

// ===== B. Dirty + Enregistrer (write bon baseHash + frontmatter octet pour octet) + Ctrl+S =====
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=edition`, () => !!document.querySelector('[data-testid="modifier"]'));
  await settle(s.page, { extraMs: 400 });
  await entrerEdition(s.page);
  check((await s.page.locator('[data-testid="dirty"]').count()) === 0, "B: a l'entree en edition, PAS encore dirty");
  // frappe -> dirty
  await s.page.locator('[data-testid="edition-content"]').click();
  await s.page.keyboard.type(" ZZZ");
  await settle(s.page, { extraMs: 250 });
  check((await s.page.locator('[data-testid="dirty"]').count()) === 1, "B: apres frappe -> indicateur 'Modifie, non enregistre'");
  await s.page.screenshot({ path: path.join(OUT, "edition-dirty-toolbar.png") });
  // Enregistrer
  await s.page.click('[data-testid="enregistrer"]');
  await settle(s.page, { extraMs: 400 });
  const etat = await s.page.evaluate(() => ({ writes: window.__writes, base: window.__lastReadHash }));
  check(etat.writes.length === 1, `B: Enregistrer -> UN appel project.asset.write (n=${etat.writes.length})`);
  check(etat.writes[0]?.baseHash === etat.base && !!etat.base, "B: write appele avec le BON baseHash (celui rendu par read)");
  check(etat.writes[0]?.text?.startsWith(FM), "B: frontmatter re-prefixe OCTET POUR OCTET en tete du texte ecrit");
  check(etat.writes[0]?.text?.includes("ZZZ"), "B: le corps edite est bien dans le texte ecrit");
  check((await s.page.locator('[data-testid="message-ok"]').count()) === 1, "B: message 'Enregistre'");
  check((await s.page.locator('[data-testid="dirty"]').count()) === 0, "B: apres Enregistrer -> dirty efface");
  // Ctrl+S declenche une sauvegarde
  await s.page.locator('[data-testid="edition-content"]').click();
  await s.page.keyboard.type(" QQ");
  await settle(s.page, { extraMs: 200 });
  await s.page.keyboard.press("Control+s");
  await settle(s.page, { extraMs: 400 });
  const apresCtrlS = await s.page.evaluate(() => window.__writes.length);
  check(apresCtrlS === 2, `B: Ctrl+S declenche la sauvegarde (n=${apresCtrlS})`);
  const tousFM = await s.page.evaluate((fm) => window.__writes.every((wr) => wr.text.startsWith(fm)), FM);
  check(tousFM, "B: toutes les sauvegardes gardent le frontmatter octet pour octet");
  await s.close();
}

// ===== C. Quitter l'edition : avec modifs -> confirmation ; sans modifs -> aucune =====
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=edition`, () => !!document.querySelector('[data-testid="modifier"]'));
  await settle(s.page, { extraMs: 400 });
  await entrerEdition(s.page);
  // sans modif -> quitter direct (retour lecture, Modifier reparait)
  await s.page.click('[data-testid="quitter-edition"]');
  await settle(s.page, { extraMs: 400 });
  check((await s.page.locator('[data-testid="confirm-quitter"]').count()) === 0, "C: quitter SANS modif -> aucune confirmation");
  check((await s.page.locator('[data-testid="modifier"]').count()) === 1, "C: retour en lecture (Modifier reparait)");
  // re-entrer, modifier, quitter -> confirmation
  await entrerEdition(s.page);
  await s.page.locator('[data-testid="edition-content"]').click();
  await s.page.keyboard.type(" X");
  await settle(s.page, { extraMs: 200 });
  await s.page.click('[data-testid="quitter-edition"]');
  await settle(s.page, { extraMs: 200 });
  check((await s.page.locator('[data-testid="confirm-quitter"]').count()) === 1, "C: quitter AVEC modifs -> confirmation");
  check(s.consoleErrors.length === 0, "C: 0 erreur console" + (s.consoleErrors.length ? " :: " + s.consoleErrors.join(" | ").slice(0, 200) : ""));
  await s.close();
}

// ===== D. Passer en Edition avec des remarques non envoyees -> confirmation =====
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=edition`, () => !!document.querySelector('[data-testid="doc-scroll"] p'));
  await settle(s.page, { extraMs: 500 });
  // ajouter une remarque (double-clic un mot -> Commenter -> saisir -> Ajouter)
  const p = s.page.locator('[data-testid="doc-scroll"] p').first();
  await p.dblclick({ position: { x: 12, y: 8 } });
  await settle(s.page, { extraMs: 180 });
  await s.page.waitForSelector('[data-testid="commenter"]', { timeout: 5000 });
  await s.page.click('[data-testid="commenter"]');
  await s.page.fill('[data-testid="saisie-remarque"]', "a revoir");
  await s.page.click('[data-testid="valider"]');
  await settle(s.page, { extraMs: 250 });
  check((await s.page.locator('[data-testid="remarque"]').count()) === 1, "D: une remarque non envoyee dans la file");
  await s.page.click('[data-testid="modifier"]');
  await settle(s.page, { extraMs: 200 });
  check((await s.page.locator('[data-testid="confirm-passer-edition"]').count()) === 1, "D: Modifier avec remarques non envoyees -> confirmation");
  await s.close();
}

// ===== E. Fence-in-list : LECTURE SEULE a l'ouverture (pas de Modifier + message) =====
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=fence`, () => !!document.querySelector('[data-testid="doc-scroll"]'));
  await settle(s.page, { extraMs: 500 });
  check((await s.page.locator('[data-testid="lecture-seule"]').count()) === 1, "E: fence-in-list -> bandeau lecture seule (message clair)");
  check((await s.page.locator('[data-testid="modifier"]').count()) === 0, "E: fence-in-list -> AUCUN bouton Modifier (edition impossible)");
  await s.page.screenshot({ path: path.join(OUT, "edition-lecture-seule.png") });
  check(s.consoleErrors.length === 0, "E: 0 erreur console" + (s.consoleErrors.length ? " :: " + s.consoleErrors.join(" | ").slice(0, 200) : ""));
  await s.close();
}

// ===== F. Garde de fidelite au save : fence-in-list injecte -> BLOQUE ; red-demo desarmee -> passe =====
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=edition`, () => !!document.querySelector('[data-testid="modifier"]'));
  await settle(s.page, { extraMs: 400 });
  await entrerEdition(s.page);
  // injecter un fence-in-list dans l'editeur (perte reelle au round-trip)
  await s.page.evaluate(() => window.__setEditionMarkdown("1. Etape avec code :\n   ```\n   PERDU_MIAGE\n   ```\n2. Suite\n"));
  await settle(s.page, { extraMs: 250 });
  const avant = await s.page.evaluate(() => window.__writes.length);
  await s.page.click('[data-testid="enregistrer"]');
  await settle(s.page, { extraMs: 350 });
  check((await s.page.locator('[data-testid="message-alerte"]').count()) === 1, "F: fence-in-list -> sauvegarde BLOQUEE avec message");
  const apresBloc = await s.page.evaluate(() => window.__writes.length);
  check(apresBloc === avant, "F: sauvegarde bloquee -> AUCUN write emis");
  await s.page.screenshot({ path: path.join(OUT, "edition-garde-alerte.png") });
  // RED-DEMO : garde desarmee -> le meme save PASSE alors que du texte est perdu
  await s.page.evaluate(() => { window.__fideliteDesarmee = true; });
  await s.page.click('[data-testid="enregistrer"]');
  await settle(s.page, { extraMs: 350 });
  const apresDesarme = await s.page.evaluate(() => window.__writes.length);
  check(apresDesarme === avant + 1, "F RED-DEMO: garde desarmee -> le write PASSE (la suite rougirait alors que du texte est perdu)");
  const perduAbsent = await s.page.evaluate(() => !window.__writes[window.__writes.length - 1].text.includes("PERDU_MIAGE"));
  check(perduAbsent, "F RED-DEMO: le texte ecrit sous garde desarmee a bien PERDU le contenu du fence (preuve que la garde protegeait)");
  check(s.consoleErrors.length === 0, "F: 0 erreur console" + (s.consoleErrors.length ? " :: " + s.consoleErrors.join(" | ").slice(0, 200) : ""));
  await s.close();
}

srv.stop();
done();
