// VERIFY-KIT lot 2c : evenement moteur (souscription watch, diff par evenement sans
// polling, disparu) + ecran de conflit a deux ecrivains. Harness stubbe (read/write/
// watch + injection d'evenements), AUCUN 8790. Les checks doublent comme FALSIFICATIONS
// (regle 9). Oracle vision : bandeau edition, ecran de conflit, diff par evenement.
import { startPreview, launchPage, makeCheck, gotoWithRetry, settle } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";
import path from "node:path";
import fs from "node:fs";

const OUT = path.resolve(process.cwd(), "verify/captures");
fs.mkdirSync(OUT, { recursive: true });
const { check, done } = makeCheck();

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
// Ajoute une remarque puis l'envoie -> pose un instantane (snapshot) en Lecture.
const envoyerUneRemarque = async (page) => {
  const p = page.locator('[data-testid="doc-scroll"] p').first();
  await p.dblclick({ position: { x: 12, y: 8 } });
  await settle(page, { extraMs: 180 });
  await page.click('[data-testid="commenter"]');
  await page.fill('[data-testid="saisie-remarque"]', "a revoir");
  await page.click('[data-testid="valider"]');
  await settle(page, { extraMs: 180 });
  await page.click('[data-testid="tout-envoyer"]');
  await settle(page, { extraMs: 300 });
};
const emit = (page, params) => page.evaluate((p) => window.__emitAssetChanged(p), params);
const CHEMIN = "/projet/demo/editable.md";

// ===== A. Souscription : watch on:true a l'ouverture, on:false au demontage =====
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=edition`, () => !!document.querySelector('[data-testid="modifier"]'));
  await settle(s.page, { extraMs: 400 });
  check(await s.page.evaluate(() => window.__watchCalls.some((c) => c.on === true)), "A: project.asset.watch on:true a l'ouverture");
  await s.page.evaluate(() => window.__unmount());
  await settle(s.page, { extraMs: 200 });
  check(await s.page.evaluate(() => window.__watchCalls.some((c) => c.on === false)), "A: project.asset.watch on:false au demontage (fermeture)");
  await s.close();
}

// ===== B. Diff par EVENEMENT (remplace le polling) + AUCUNE requete hors evenement =====
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=edition`, () => !!document.querySelector('[data-testid="doc-scroll"] p'));
  await settle(s.page, { extraMs: 500 });
  await envoyerUneRemarque(s.page);
  check((await s.page.locator('[data-testid="attente-evenement"]').count()) === 1, "B: apres envoi -> 'en attente' (pas de polling)");
  // PAS de polling : sans evenement, le compteur de lectures ne bouge pas.
  const readsAvant = await s.page.evaluate(() => window.__reads.length);
  await settle(s.page, { extraMs: 1300 });
  const readsApres = await s.page.evaluate(() => window.__reads.length);
  check(readsApres === readsAvant, `B: AUCUNE requete read hors evenement (polling retire) (avant=${readsAvant} apres=${readsApres})`);
  // Un agent edit le disque, PUIS l'evenement arrive -> diff automatique.
  await s.page.evaluate(() => { window.__docContent = window.__docContent + "\n\nLigne ajoutee par un agent.\n"; });
  await emit(s.page, { slug: "demo", path: CHEMIN, hash: "H-NEW", origine: "externe" });
  await s.page.waitForSelector('[data-testid="vue-diff"]', { timeout: 5000 });
  check((await s.page.locator('[data-testid="vue-diff"]').count()) === 1, "B: evenement externe -> DIFF automatique (sans clic ni polling)");
  check((await s.page.locator('[data-diff="add"]').count()) >= 1, "B: le diff montre l'ajout de l'agent");
  await s.page.screenshot({ path: path.join(OUT, "conflit-diff-evenement.png") });
  check(s.consoleErrors.length === 0, "B: 0 erreur console" + (s.consoleErrors.length ? " :: " + s.consoleErrors.join(" | ").slice(0, 200) : ""));
  await s.close();
}

// ===== C. Evenement BERLIOZ ignore (sa propre sauvegarde) =====
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=edition`, () => !!document.querySelector('[data-testid="doc-scroll"] p'));
  await settle(s.page, { extraMs: 500 });
  await envoyerUneRemarque(s.page);
  const readsAvant = await s.page.evaluate(() => window.__reads.length);
  await emit(s.page, { slug: "demo", path: CHEMIN, hash: "H-SELF", origine: "berlioz" });
  await settle(s.page, { extraMs: 400 });
  check((await s.page.locator('[data-testid="vue-diff"]').count()) === 0, "C: evenement origine BERLIOZ -> aucun diff");
  check((await s.page.evaluate(() => window.__reads.length)) === readsAvant, "C: evenement berlioz -> aucune relecture");
  await s.close();
}

// ===== D. Evenement externe en EDITION -> bandeau non bloquant, texte intact =====
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=edition`, () => !!document.querySelector('[data-testid="modifier"]'));
  await settle(s.page, { extraMs: 400 });
  await entrerEdition(s.page);
  await s.page.locator('[data-testid="edition-content"]').click();
  await s.page.keyboard.type(" MON_TEXTE");
  await settle(s.page, { extraMs: 200 });
  await emit(s.page, { slug: "demo", path: CHEMIN, hash: "H-EXT", origine: "externe" });
  await settle(s.page, { extraMs: 300 });
  check((await s.page.locator('[data-testid="banniere-externe"]').count()) === 1, "D: evenement externe en Edition -> bandeau non bloquant");
  check((await s.page.locator('[data-testid="mode-edition"]').count()) === 1, "D: l'edition n'est PAS fermee par l'evenement");
  check(/MON_TEXTE/.test(await s.page.locator('[data-testid="edition-content"]').innerText()), "D: le texte de Matteo est INTACT (evenement ne touche pas au contenu)");
  await s.page.screenshot({ path: path.join(OUT, "conflit-banniere-edition.png") });
  await s.close();
}

// ===== E. Ecran de conflit au save : diff + 2 choix, texte conserve (falsif 8) =====
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=edition`, () => !!document.querySelector('[data-testid="modifier"]'));
  await settle(s.page, { extraMs: 400 });
  await entrerEdition(s.page);
  await s.page.locator('[data-testid="edition-content"]').click();
  await s.page.keyboard.type(" VERSIONMATTEO"); // sans underscore : le serialiseur markdown echappe `_`
  await settle(s.page, { extraMs: 200 });
  // le disque a change + conflit force au prochain write
  await s.page.evaluate(() => { window.__docContent = "---\ntitle: Document editable\ntags:\n  - lot2b\n---\n\n# Version du DISQUE modifiee par un agent\n"; window.__conflictNext = true; });
  await s.page.click('[data-testid="enregistrer"]');
  await settle(s.page, { extraMs: 350 });
  check((await s.page.locator('[data-testid="ecran-conflit"]').count()) === 1, "E: conflit -> ecran de conflit affiche");
  check((await s.page.locator('[data-testid="conflit-diff"] [data-diff]').count()) >= 1, "E: l'ecran de conflit montre un diff base vs disque");
  check(/VERSIONMATTEO/.test(await s.page.locator('[data-testid="edition-content"]').innerText()), "E/falsif8: apres conflit, l'editeur porte le texte de MATTEO, pas celui du disque");
  await s.page.screenshot({ path: path.join(OUT, "conflit-ecran.png") });
  // "Garder ma version" : re-write avec le hash du disque, disque ecrase par Matteo
  const writesAvant = await s.page.evaluate(() => window.__writes.length);
  await s.page.click('[data-testid="garder-ma-version"]');
  await settle(s.page, { extraMs: 400 });
  const apres = await s.page.evaluate(() => ({ writes: window.__writes, disque: window.__docContent }));
  check(apres.writes.length === writesAvant + 1, "E: 'Garder ma version' -> un nouveau write");
  check(/^DISQUE-/.test(apres.writes[apres.writes.length - 1].baseHash), "E: 'Garder ma version' -> write avec le hash du DISQUE (conflit tranche)");
  check(/VERSIONMATTEO/.test(apres.disque), "E: 'Garder ma version' -> le disque porte le texte de Matteo");
  check((await s.page.locator('[data-testid="ecran-conflit"]').count()) === 0, "E: apres choix -> ecran de conflit ferme");
  await s.close();
}

// ===== F. Ecran de conflit : "Reprendre la version du disque" -> editeur = disque, aucun write =====
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=edition`, () => !!document.querySelector('[data-testid="modifier"]'));
  await settle(s.page, { extraMs: 400 });
  await entrerEdition(s.page);
  await s.page.locator('[data-testid="edition-content"]').click();
  await s.page.keyboard.type(" A_JETER");
  await settle(s.page, { extraMs: 200 });
  await s.page.evaluate(() => { window.__docContent = "---\ntitle: Document editable\ntags:\n  - lot2b\n---\n\n# CONTENU DU DISQUE a reprendre\n"; window.__conflictNext = true; });
  await s.page.click('[data-testid="enregistrer"]');
  await settle(s.page, { extraMs: 350 });
  const writesAvant = await s.page.evaluate(() => window.__writes.length);
  await s.page.click('[data-testid="reprendre-disque"]');
  await settle(s.page, { extraMs: 300 });
  check(/CONTENU DU DISQUE/.test(await s.page.locator('[data-testid="edition-content"]').innerText()), "F: 'Reprendre' -> l'editeur affiche le contenu du disque");
  check(!/A_JETER/.test(await s.page.locator('[data-testid="edition-content"]').innerText()), "F: 'Reprendre' -> le texte de Matteo est remplace (sur son choix)");
  check((await s.page.evaluate(() => window.__writes.length)) === writesAvant, "F: 'Reprendre' -> AUCUN write");
  check((await s.page.locator('[data-testid="dirty"]').count()) === 0, "F: 'Reprendre' -> dirty a zero");
  await s.close();
}

// ===== G. Drapeau ecriture EN VOL : deux Enregistrer rapproches -> UN seul write =====
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=edition`, () => !!document.querySelector('[data-testid="modifier"]'));
  await settle(s.page, { extraMs: 400 });
  await entrerEdition(s.page);
  await s.page.locator('[data-testid="edition-content"]').click();
  await s.page.keyboard.type(" X");
  await s.page.evaluate(() => { window.__writeDelayMs = 400; }); // garde le 1er write en vol
  await settle(s.page, { extraMs: 150 });
  await s.page.click('[data-testid="enregistrer"]');
  await s.page.keyboard.press("Control+s"); // 2e demande PENDANT le write en vol -> ignoree
  await settle(s.page, { extraMs: 700 });
  check((await s.page.evaluate(() => window.__writes.length)) === 1, "G: deux sauvegardes rapprochees (write en vol) -> UN seul write");
  await s.close();
}

// ===== H. Fichier disparu au watch (hash null) -> 'disparu' =====
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=edition`, () => !!document.querySelector('[data-testid="doc-scroll"] p'));
  await settle(s.page, { extraMs: 500 });
  await envoyerUneRemarque(s.page);
  await emit(s.page, { slug: "demo", path: CHEMIN, hash: null, origine: "externe" });
  await settle(s.page, { extraMs: 300 });
  check((await s.page.locator('[data-testid="diff-disparu"]').count()) === 1, "H: evenement hash:null -> 'disparu' affiche");
  await s.close();
}

// ===== I. Surveillance indisponible (watch ok:false) -> message + bouton manuel =====
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=edition&watchfail=1`, () => !!document.querySelector('[data-testid="doc-scroll"] p'));
  await settle(s.page, { extraMs: 500 });
  await envoyerUneRemarque(s.page);
  check((await s.page.locator('[data-testid="surveillance-indispo"]').count()) === 1, "I: watch ok:false -> message 'surveillance indisponible'");
  check((await s.page.locator('[data-testid="voir-changements"]').count()) === 1, "I: bouton manuel 'Voir les changements' present en secours");
  // le bouton manuel marche toujours
  await s.page.evaluate(() => { window.__docContent = window.__docContent + "\n\nAjout manuel.\n"; });
  await s.page.click('[data-testid="voir-changements"]');
  await s.page.waitForSelector('[data-testid="vue-diff"]', { timeout: 5000 });
  check((await s.page.locator('[data-testid="vue-diff"]').count()) === 1, "I: le bouton manuel produit le diff (secours operationnel)");
  await s.close();
}

srv.stop();
done();
