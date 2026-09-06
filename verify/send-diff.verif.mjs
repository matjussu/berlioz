// VERIFY lot 1c : envoi a un agent + diff, sur la VRAIE vue Document (?case=md).
// Harness isole : chat.send et project.asset.read STUBBES (contenu MUTABLE via
// window.__docContent, appels chat.send dans window.__chatSends). JAMAIS 8790.
// Falsifications regle 9 : chat.send avec le bon slug + texte ; file videe + decorations
// retirees ; INCHANGE -> aucun faux diff ; MODIFIE -> diff exact ; passage disparu -> bloque.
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

// Lot 1d : le diff AUTOMATIQUE (polling) est desactive ici. Cette regression couvre
// le flux MANUEL du lot 1c (envoi / bouton Voir les changements / gardes) ; le polling
// automatique a son propre vecteur, send-diff-auto.verif.mjs. Sans ce seam, un tick de
// poll pourrait pre-empter le clic manuel et rendre le vecteur non deterministe.
const s = await launchPage({ device: "desktop", init: () => { window.__pollDiffConfig = { desactive: true }; } });
await gotoWithRetry(s.page, `${srv.baseUrl}/?case=md`, () => !!document.querySelector('[data-testid="doc-scroll"] p'));
await settle(s.page, { extraMs: 700 });

const MD = await s.page.evaluate(() => window.__docContent);

// ---- FIX GARDE RENDU : un passage traversant lien + gras + italique est ENVOYE, pas bloque a tort ----
// (bug recette : la garde comparait le texte RENDU au markdown BRUT ; ici le passage traverse le
// formatage, donc n'existe pas verbatim dans le source). Triple-clic = paragraphe entier rendu.
{
  const pf = s.page.locator('[data-testid="doc-scroll"] p').last();
  await pf.scrollIntoViewIfNeeded();
  const box = await pf.boundingBox();
  // selection SOURIS d'une plage qui traverse tout le paragraphe (lien + gras + italique)
  await s.page.mouse.move(box.x + 4, box.y + 6);
  await s.page.mouse.down();
  await s.page.mouse.move(box.x + box.width - 8, box.y + box.height - 6, { steps: 10 });
  await s.page.mouse.up();
  await settle(s.page, { extraMs: 200 });
  await s.page.waitForSelector('[data-testid="commenter"]', { timeout: 5000 });
  await s.page.click('[data-testid="commenter"]');
  await s.page.waitForSelector('[data-testid="saisie-remarque"]', { timeout: 3000 });
  await s.page.fill('[data-testid="saisie-remarque"]', "revoir cette procedure");
  await s.page.click('[data-testid="valider"]');
  await settle(s.page, { extraMs: 220 });
  const passageF = ((await s.page.locator('[data-testid="remarque"] blockquote').first().textContent()) || "").trim();
  check(
    /analytics\.google\.com/.test(passageF) && /Admin/.test(passageF) && /Gestion des acces/.test(passageF),
    `passage traverse lien + gras + italique (passage="${passageF.slice(0, 48)}...")`,
  );
  await s.page.selectOption('[data-testid="selecteur-agent"]', "claudette");
  const avant = (await s.page.evaluate(() => window.__chatSends)).length;
  await s.page.locator('[data-testid="envoyer-un"]').first().click();
  await settle(s.page, { extraMs: 250 });
  check((await s.page.locator('[data-testid="signal-envoi"]').count()) === 0, "FIX : passage formate -> PAS de faux 'passage disparu'");
  check((await s.page.evaluate(() => window.__chatSends)).length === avant + 1, "FIX : passage formate -> chat.send APPELE (envoye)");
  check((await s.page.locator('[data-testid="remarque"]').count()) === 0, "FIX : passage formate -> la remarque quitte la file");
  // reset des appels pour les blocs suivants (compte a partir de zero)
  await s.page.evaluate(() => { window.__chatSends = []; });
}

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
  await settle(s.page, { extraMs: 220 });
}

// ---- COLD-START : un agent STOPPED est demarre (agent.start) AVANT chat.send ----
{
  await s.page.evaluate(() => { window.__calls = []; window.__chatSends = []; });
  await commenter(2, "point pour un agent arrete");
  await s.page.selectOption('[data-testid="selecteur-agent"]', "agenttest");
  await s.page.locator('[data-testid="envoyer-un"]').first().click();
  await settle(s.page, { extraMs: 500 });
  const callsCS = await s.page.evaluate(() => window.__calls);
  const iStart = callsCS.findIndex((c) => c.m === "agent.start" && c.agent === "agenttest");
  const iSend = callsCS.findIndex((c) => c.m === "chat.send" && c.agent === "agenttest");
  check(iStart >= 0, "cold-start : agent.start appele pour un agent STOPPED");
  check(iSend >= 0 && iStart < iSend, "cold-start : agent.start AVANT chat.send");
  check((await s.page.locator('[data-testid="remarque"]').count()) === 0, "cold-start : la remarque a bien ete envoyee (quitte la file)");
}

// ---- AGENT RUNNING : aucun agent.start inutile ----
{
  await s.page.evaluate(() => { window.__calls = []; });
  await commenter(2, "point pour un agent running");
  await s.page.selectOption('[data-testid="selecteur-agent"]', "vera");
  await s.page.locator('[data-testid="envoyer-un"]').first().click();
  await settle(s.page, { extraMs: 300 });
  const callsRun = await s.page.evaluate(() => window.__calls);
  check(!callsRun.some((c) => c.m === "agent.start"), "agent RUNNING : AUCUN agent.start (pas de cold-start inutile)");
  check(callsRun.some((c) => c.m === "chat.send" && c.agent === "vera"), "agent running : chat.send appele directement");
}

// ---- ENVOI : 2 remarques, agent choisi, Tout envoyer ----
await commenter(2, "reformuler l'entete");
await commenter(4, "verifier la valeur");
check((await s.page.locator('[data-testid="remarque"]').count()) === 2, "2 remarques avant envoi");
// selecteur : tous les agents du stub (2), on choisit vera
const optionsAgents = await s.page.locator('[data-testid="selecteur-agent"] option').count();
check(optionsAgents >= 2, `selecteur peuple par agent.list (${optionsAgents} options)`);
await s.page.evaluate(() => { window.__chatSends = []; });
await s.page.selectOption('[data-testid="selecteur-agent"]', "vera");
await s.page.click('[data-testid="tout-envoyer"]');
await settle(s.page, { extraMs: 250 });

const envois = await s.page.evaluate(() => window.__chatSends);
check(envois.length === 1, `chat.send appele une fois (n=${envois.length})`);
check(envois[0]?.agent === "vera", `chat.send avec le BON slug (agent=${envois[0]?.agent})`);
const texte = envois[0]?.text || "";
check(texte.startsWith("Review du fichier docs/rapport.md (2 remarque"), "message : entete avec chemin relatif + N");
check(/1\) Passage : "/.test(texte) && /2\) Passage : "/.test(texte), "message : 2 passages numerotes");
check(texte.includes("reformuler l'entete") && texte.includes("verifier la valeur"), "message : les remarques presentes");
check((await s.page.locator('[data-testid="remarque"]').count()) === 0, "apres envoi : file VIDEE (les envoyees quittent)");
check((await s.page.locator("[data-comment]").count()) === 0, "apres envoi : decorations RETIREES");
check((await s.page.locator('[data-testid="voir-changements"]').count()) === 1, "instantane pris : bouton Voir les changements present");

// ---- INCHANGE : jamais un faux diff ----
await s.page.click('[data-testid="voir-changements"]');
await settle(s.page, { extraMs: 200 });
check((await s.page.locator('[data-testid="diff-inchange"]').count()) === 1, "fichier inchange -> 'Aucun changement' (jamais un faux diff)");
check((await s.page.locator('[data-testid="vue-diff"]').count()) === 0, "inchange -> aucune vue diff affichee");

// ---- MODIFIE : diff exact ----
const MD_MODIF = MD.replace("Fin du document.", "Fin du document, revu par l'agent.");
await s.page.evaluate((c) => { window.__docContent = c; }, MD_MODIF);
await s.page.click('[data-testid="voir-changements"]');
await s.page.waitForSelector('[data-testid="vue-diff"]', { timeout: 4000 });
await settle(s.page, { extraMs: 200 });
await s.page.screenshot({ path: path.join(OUT, "send-diff.png") });
const diffTxt = await s.page.evaluate(() => ({
  add: [...document.querySelectorAll('[data-diff="add"]')].map((e) => e.textContent).join("\n"),
  del: [...document.querySelectorAll('[data-diff="del"]')].map((e) => e.textContent).join("\n"),
}));
check(diffTxt.add.includes("revu par l'agent"), "diff exact : ligne AJOUTEE contient la modif");
check(diffTxt.del.includes("Fin du document."), "diff exact : ligne SUPPRIMEE contient l'ancienne");

// ---- VOIR LA NOUVELLE VERSION : recharge le rendu ----
await s.page.click('[data-testid="nouvelle-version"]');
await settle(s.page, { extraMs: 400 });
check((await s.page.locator('[data-testid="vue-diff"]').count()) === 0, "nouvelle version : la vue diff se ferme");
check((await s.page.locator('[data-testid="voir-changements"]').count()) === 0, "nouvelle version : l'instantane est oublie");
const rendu = await s.page.evaluate(() => document.querySelector('[data-testid="doc-scroll"]')?.textContent || "");
check(rendu.includes("revu par l'agent"), "nouvelle version : le rendu reflete le contenu a jour");

// ---- PASSAGE DISPARU : envoi bloque et signale ----
await commenter(2, "sur ce titre");
const passage = ((await s.page.locator('[data-testid="remarque"] blockquote').first().textContent()) || "").trim();
const MD_SANS = MD_MODIF.split(passage).join("REMPLACE");
await s.page.evaluate((c) => { window.__docContent = c; }, MD_SANS);
const envoisAvant = (await s.page.evaluate(() => window.__chatSends)).length;
await s.page.locator('[data-testid="envoyer-un"]').first().click();
await settle(s.page, { extraMs: 250 });
check((await s.page.locator('[data-testid="signal-envoi"]').count()) === 1, "passage disparu -> envoi SIGNALE");
check((await s.page.locator('[data-testid="remarque"]').count()) === 1, "passage disparu -> remarque NON envoyee (reste dans la file)");
check((await s.page.evaluate(() => window.__chatSends)).length === envoisAvant, "passage disparu -> chat.send NON appele (bloque, pas en silence)");

check(s.consoleErrors.length === 0, "0 erreur console" + (s.consoleErrors.length ? " :: " + s.consoleErrors.join(" | ").slice(0, 300) : ""));

await s.close();
srv.stop();
done();
