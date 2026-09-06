// VERIFY lot 1d REECRIT pour le lot 2c : le diff AUTOMATIQUE arrive desormais par
// l'EVENEMENT moteur project.asset.changed (plus de polling). Ce vecteur garde ce qui
// lui est PROPRE : diff sans barre + defilement a la PREMIERE modif (fixture longue).
// L'auto-diff generique, le "berlioz ignore", le "disparu" et la surveillance
// indisponible sont couverts par conflit-evenement.verif.mjs. Harness stubbe (read/
// write/watch + injection d'evenements), JAMAIS 8790. Falsifs regle 9 par assertion DOM.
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

const s = await launchPage({ device: "desktop" });

async function commenter(pIndex, remarque) {
  const p = s.page.locator('[data-testid="doc-scroll"] p').nth(pIndex);
  await p.scrollIntoViewIfNeeded();
  await p.dblclick({ position: { x: 12, y: 8 } });
  await settle(s.page, { extraMs: 180 });
  await s.page.waitForSelector('[data-testid="commenter"]', { timeout: 5000 });
  await s.page.click('[data-testid="commenter"]');
  await s.page.waitForSelector('[data-testid="saisie-remarque"]', { timeout: 3000 });
  await s.page.fill('[data-testid="saisie-remarque"]', remarque);
  await s.page.click('[data-testid="valider"]');
  await settle(s.page, { extraMs: 200 });
}
async function envoyer(agent = "vera") {
  await s.page.selectOption('[data-testid="selecteur-agent"]', agent);
  await s.page.click('[data-testid="tout-envoyer"]');
  await settle(s.page, { extraMs: 250 });
}
const reads = () => s.page.evaluate(() => window.__reads.length);
const emit = (p) => s.page.evaluate((pp) => window.__emitAssetChanged(pp), p);

// ---- PHASE A : diff AUTOMATIQUE par EVENEMENT, sans clic ni polling ----
await gotoWithRetry(s.page, `${srv.baseUrl}/?case=md`, () => !!document.querySelector('[data-testid="doc-scroll"] p'));
await settle(s.page, { extraMs: 700 });
const chemin = await s.page.evaluate(() => document.querySelector('[title]')?.getAttribute("title"));
await commenter(2, "reformuler ce passage");
await envoyer("vera");
check((await s.page.locator('[data-testid="voir-changements"]').count()) === 1, "envoi : instantane pris (bouton manuel de secours present)");
// sans evenement, aucune requete (le polling est retire)
const r0 = await reads();
await s.page.waitForTimeout(1000);
check((await reads()) === r0, "aucune requete hors evenement (polling retire)");
// l'agent modifie le disque, l'EVENEMENT declenche la relecture + le diff
await s.page.evaluate(() => { window.__docContent = window.__docContent.replace("Fin du document.", "Fin du document, revu par l'agent."); });
await emit({ slug: "demo", path: chemin, hash: "H-1", origine: "externe" });
await s.page.waitForSelector('[data-testid="vue-diff"]', { timeout: 4000 });
check(true, "diff AUTOMATIQUE : la vue diff apparait par evenement, sans clic");
const diffTxt = await s.page.evaluate(() => ({
  add: [...document.querySelectorAll('[data-diff="add"]')].map((e) => e.textContent).join("\n"),
  del: [...document.querySelectorAll('[data-diff="del"]')].map((e) => e.textContent).join("\n"),
}));
check(diffTxt.add.includes("revu par l'agent"), "diff exact : ligne ajoutee contient la modif de l'agent");
check(diffTxt.del.includes("Fin du document."), "diff exact : ligne supprimee contient l'ancienne");
// diff SANS barre (aucune gouttiere de signes)
check((await s.page.locator('[data-testid="vue-diff"] [data-diff] span').count()) === 0, "diff sans barre : aucune gouttiere de signes (span) dans les lignes");
check((await s.page.locator('[data-testid="vue-diff"] [data-diff="add"]').count()) >= 1, "diff sans barre : ajouts reperables (data-diff=add)");
check((await s.page.locator('[data-testid="vue-diff"] [data-diff="del"]').count()) >= 1, "diff sans barre : retraits reperables (data-diff=del)");
await s.page.screenshot({ path: path.join(OUT, "send-diff-auto.png") });

// ---- PHASE B : defilement a la PREMIERE modification (fixture longue), par evenement ----
await gotoWithRetry(s.page, `${srv.baseUrl}/?case=long`, () => !!document.querySelector('[data-testid="doc-scroll"] p'));
await settle(s.page, { extraMs: 700 });
const cheminLong = await s.page.evaluate(() => document.querySelector('[title]')?.getAttribute("title"));
await commenter(0, "point d'entree");
await envoyer("vera");
const LONG = await s.page.evaluate(() => window.__docContent);
const LONG_MOD = LONG
  .replace("PREMIERE_CIBLE originale", "PREMIERE_CIBLE modifiee par l'agent")
  .replace("DERNIERE_CIBLE originale", "DERNIERE_CIBLE modifiee par l'agent");
check(LONG_MOD !== LONG && /PREMIERE_CIBLE modifiee/.test(LONG_MOD) && /DERNIERE_CIBLE modifiee/.test(LONG_MOD), "fixture longue : deux cibles (tot sous le pli + tardive) preparees");
await s.page.evaluate((c) => { window.__docContent = c; }, LONG_MOD);
await emit({ slug: "demo", path: cheminLong, hash: "H-2", origine: "externe" });
await s.page.waitForSelector('[data-testid="vue-diff"]', { timeout: 4000 });
await settle(s.page, { extraMs: 300 }); // laisse le rAF de defilement s'appliquer
const scroll = await s.page.evaluate(() => {
  const cont = document.querySelector('[data-testid="diff-scroll"]');
  const modifs = [...cont.querySelectorAll('[data-diff="add"],[data-diff="del"]')];
  const premier = modifs[0];
  const dernier = modifs[modifs.length - 1];
  const dc = cont.getBoundingClientRect();
  return {
    scrollTop: cont.scrollTop,
    contHeight: dc.height,
    premierTexte: premier ? premier.textContent : null,
    dernierTexte: dernier ? dernier.textContent : null,
    premierOffset: premier ? premier.getBoundingClientRect().top - dc.top : null,
    dernierOffset: dernier ? dernier.getBoundingClientRect().top - dc.top : null,
  };
});
check(/PREMIERE_CIBLE/.test(scroll.premierTexte || ""), `1re modif dans l'ordre du doc = PREMIERE_CIBLE (texte="${(scroll.premierTexte || "").slice(0, 40)}")`);
check(/DERNIERE_CIBLE/.test(scroll.dernierTexte || ""), `derniere modif = DERNIERE_CIBLE`);
check(scroll.scrollTop > 20, `defile vers le bas : scrollTop=${Math.round(scroll.scrollTop)} px (pas le haut)`);
check(Math.abs(scroll.premierOffset) < 60, `1re modif amenee EN HAUT du volet : offset=${Math.round(scroll.premierOffset)} px (~0)`);
check(scroll.dernierOffset > scroll.contHeight * 0.25, `PAS defile a la derniere : DERNIERE_CIBLE reste plus bas (offset=${Math.round(scroll.dernierOffset)} px)`);
await s.page.screenshot({ path: path.join(OUT, "send-diff-scroll.png") });

// ---- PHASE C : "Voir la nouvelle version" oublie l'instantane, bouton manuel en secours ----
await s.page.click('[data-testid="nouvelle-version"]');
await settle(s.page, { extraMs: 300 });
check((await s.page.locator('[data-testid="vue-diff"]').count()) === 0, "voir la nouvelle version : le diff se ferme");
check((await s.page.locator('[data-testid="voir-changements"]').count()) === 0, "voir la nouvelle version : l'instantane est oublie (plus de bouton manuel)");

check(s.consoleErrors.length === 0, "0 erreur console" + (s.consoleErrors.length ? " :: " + s.consoleErrors.join(" | ").slice(0, 300) : ""));
await s.close();
srv.stop();
done();
