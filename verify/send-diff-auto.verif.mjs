// VERIFY lot 1d : diff AUTOMATIQUE (polling borne) + defilement a la 1re modif +
// diff sans barre. Sur la VRAIE vue Document, harness isole (chat.send /
// project.asset.read STUBBES, contenu MUTABLE via window.__docContent, lectures
// comptees dans window.__reads, config du poll surchargee par window.__pollDiffConfig).
// JAMAIS 8790. Falsifications regle 9 :
//   - ne demarre pas sans envoi (pas d'instantane -> 0 lecture de poll)
//   - demarre apres envoi et s'arrete au 1er diff (aucune lecture apres arret)
//   - s'arrete au timeout, bouton manuel en secours
//   - defilement cible la 1re modif dans l'ordre du doc (pas la derniere, pas le haut)
//   - diff sans barre (aucune gouttiere de signes dans les lignes)
//   - SABOTAGE (saboterArret) : le poll ne s'arrete plus -> les lectures continuent,
//     ce qui PROUVE que le check "aucune requete apres arret" mord bien.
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
const vueDiff = () => s.page.locator('[data-testid="vue-diff"]').count();

// ---- PHASE A : ne demarre pas sans envoi (aucun instantane) ----
await gotoWithRetry(s.page, `${srv.baseUrl}/?case=md`, () => !!document.querySelector('[data-testid="doc-scroll"] p'));
await settle(s.page, { extraMs: 700 });
const readsA0 = await reads();
await s.page.waitForTimeout(1200);
const readsA1 = await reads();
check(readsA1 === readsA0, `ne demarre pas sans envoi : aucune lecture de poll hors instantane (reads ${readsA0}->${readsA1})`);
check((await vueDiff()) === 0, "sans envoi : aucune vue diff");

// ---- PHASE B : demarre apres envoi, s'arrete au 1er diff, aucune requete apres arret ----
await s.page.evaluate(() => { window.__pollDiffConfig = { intervalleMs: 120, timeoutMs: 100000 }; });
await commenter(2, "reformuler ce passage");
await envoyer("vera");
check((await s.page.locator('[data-testid="voir-changements"]').count()) === 1, "envoi effectue : instantane pris (bouton manuel de secours present)");

const readsApresEnvoi = await reads();
await s.page.waitForTimeout(500); // ~4 ticks a 120 ms
const readsPolling = await reads();
check(readsPolling > readsApresEnvoi, `polling actif apres envoi : lectures en cours (reads ${readsApresEnvoi}->${readsPolling})`);
check((await vueDiff()) === 0, "contenu inchange : PAS de faux diff automatique");
check((await s.page.locator('[data-testid="poll-attente"]').count()) === 1, "etat visible : ligne 'En attente...' affichee pendant le poll");
await s.page.screenshot({ path: path.join(OUT, "send-diff-attente.png") });

// l'agent modifie le fichier -> le diff doit apparaitre TOUT SEUL (revirement Q1)
const MD = await s.page.evaluate(() => window.__docContent);
await s.page.evaluate((c) => { window.__docContent = c; }, MD.replace("Fin du document.", "Fin du document, revu par l'agent."));
await s.page.waitForSelector('[data-testid="vue-diff"]', { timeout: 4000 });
check(true, "diff AUTOMATIQUE : la vue diff apparait sans clic de Matteo");
await settle(s.page, { extraMs: 150 });
const readsAuDiff = await reads();
await s.page.waitForTimeout(800); // ~6 ticks si le poll ne s'etait pas arrete
const readsApresDiff = await reads();
check(readsApresDiff === readsAuDiff, `s'arrete au 1er diff : AUCUNE lecture apres arret (reads ${readsAuDiff}->${readsApresDiff})`);
check((await vueDiff()) === 1, "apres arret : la vue diff reste affichee");
check((await s.page.locator('[data-testid="poll-attente"]').count()) === 0, "etat visible : ligne 'En attente' disparait apres arret au diff");
check((await s.page.locator('[data-testid="poll-timeout"]').count()) === 0, "etat visible : pas de message timeout quand un diff a ete trouve");

// diff exact (le contenu est bien compare)
const diffTxt = await s.page.evaluate(() => ({
  add: [...document.querySelectorAll('[data-diff="add"]')].map((e) => e.textContent).join("\n"),
  del: [...document.querySelectorAll('[data-diff="del"]')].map((e) => e.textContent).join("\n"),
}));
check(diffTxt.add.includes("revu par l'agent"), "diff exact : ligne ajoutee contient la modif de l'agent");
check(diffTxt.del.includes("Fin du document."), "diff exact : ligne supprimee contient l'ancienne");

// ---- PHASE D : diff SANS barre (assertion DOM) ----
check(
  (await s.page.locator('[data-testid="vue-diff"] [data-diff] span').count()) === 0,
  "diff sans barre : aucune gouttiere de signes (span) dans les lignes de diff",
);
check((await s.page.locator('[data-testid="vue-diff"] [data-diff="add"]').count()) >= 1, "diff sans barre : les ajouts restent reperables (data-diff=add)");
check((await s.page.locator('[data-testid="vue-diff"] [data-diff="del"]').count()) >= 1, "diff sans barre : les retraits restent reperables (data-diff=del)");
await s.page.screenshot({ path: path.join(OUT, "send-diff-auto.png") });

// ---- PHASE C : s'arrete au TIMEOUT, bouton manuel en secours ----
await s.page.click('[data-testid="nouvelle-version"]');
await settle(s.page, { extraMs: 300 });
await s.page.evaluate(() => { window.__pollDiffConfig = { intervalleMs: 120, timeoutMs: 500 }; });
await commenter(2, "un autre point");
await envoyer("vera");
// contenu inchange apres l'envoi -> le poll doit s'arreter au timeout (500 ms), pas tourner sans fin
await s.page.waitForTimeout(1200); // bien au-dela du timeout
const readsPostTimeout = await reads();
await s.page.waitForTimeout(800);
const readsPostTimeout2 = await reads();
check(readsPostTimeout2 === readsPostTimeout, `s'arrete au timeout : plus aucune lecture apres la borne (reads ${readsPostTimeout}->${readsPostTimeout2})`);
check((await vueDiff()) === 0, "timeout atteint sans changement : pas de diff automatique");
check((await s.page.locator('[data-testid="poll-timeout"]').count()) === 1, "etat visible : message timeout affiche apres la borne");
check((await s.page.locator('[data-testid="poll-attente"]').count()) === 0, "etat visible : plus de ligne 'En attente' au timeout");
await s.page.screenshot({ path: path.join(OUT, "send-diff-timeout.png") });

// SECOURS : l'agent modifie APRES le timeout ; le bouton manuel doit encore afficher le diff
const MD2 = await s.page.evaluate(() => window.__docContent);
await s.page.evaluate((c) => { window.__docContent = c + "\n\nAjout tardif par l'agent."; }, MD2);
await s.page.click('[data-testid="voir-changements"]');
await s.page.waitForSelector('[data-testid="vue-diff"]', { timeout: 4000 });
check(true, "bouton manuel en secours : affiche le diff apres le timeout du polling");
check((await s.page.locator('[data-testid="poll-timeout"]').count()) === 0, "etat visible : le message timeout disparait quand le diff manuel s'affiche");

// ---- PHASE E : defilement a la PREMIERE modification (fixture longue) ----
await gotoWithRetry(s.page, `${srv.baseUrl}/?case=long`, () => !!document.querySelector('[data-testid="doc-scroll"] p'));
await settle(s.page, { extraMs: 700 });
await s.page.evaluate(() => { window.__pollDiffConfig = { intervalleMs: 120, timeoutMs: 100000 }; });
await commenter(0, "point d'entree");
await envoyer("vera");
const LONG = await s.page.evaluate(() => window.__docContent);
const LONG_MOD = LONG
  .replace("PREMIERE_CIBLE originale", "PREMIERE_CIBLE modifiee par l'agent")
  .replace("DERNIERE_CIBLE originale", "DERNIERE_CIBLE modifiee par l'agent");
check(
  LONG_MOD !== LONG && /PREMIERE_CIBLE modifiee/.test(LONG_MOD) && /DERNIERE_CIBLE modifiee/.test(LONG_MOD),
  "fixture longue : deux cibles (tot sous le pli + tardive) preparees",
);
await s.page.evaluate((c) => { window.__docContent = c; }, LONG_MOD);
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
    maxScroll: cont.scrollHeight - cont.clientHeight,
    contHeight: dc.height,
    nbModifs: modifs.length,
    premierTexte: premier ? premier.textContent : null,
    dernierTexte: dernier ? dernier.textContent : null,
    premierOffset: premier ? premier.getBoundingClientRect().top - dc.top : null,
    dernierOffset: dernier ? dernier.getBoundingClientRect().top - dc.top : null,
  };
});
check(/PREMIERE_CIBLE/.test(scroll.premierTexte || ""), `1re modif dans l'ordre du doc = PREMIERE_CIBLE (texte="${(scroll.premierTexte || "").slice(0, 40)}")`);
check(/DERNIERE_CIBLE/.test(scroll.dernierTexte || ""), `derniere modif = DERNIERE_CIBLE (texte="${(scroll.dernierTexte || "").slice(0, 40)}")`);
check(scroll.scrollTop > 20, `defile vers le bas : scrollTop=${Math.round(scroll.scrollTop)} px > 0 (pas le haut du doc)`);
check(Math.abs(scroll.premierOffset) < 60, `1re modif amenee EN HAUT du volet : offset=${Math.round(scroll.premierOffset)} px (~0)`);
check(
  scroll.dernierOffset > scroll.contHeight * 0.25,
  `PAS defile a la derniere : DERNIERE_CIBLE reste plus bas (offset=${Math.round(scroll.dernierOffset)} px / conteneur ${Math.round(scroll.contHeight)} px)`,
);
await s.page.screenshot({ path: path.join(OUT, "send-diff-scroll.png") });

// ---- PHASE G : pas de chevauchement de ticks (lecture plus longue que l'intervalle) ----
// Lectures LENTES (300 ms) + intervalle court (100 ms) : sans garde, plusieurs ticks
// liraient en parallele. Le drapeau enLecture doit maintenir la concurrence a 1.
await gotoWithRetry(s.page, `${srv.baseUrl}/?case=md`, () => !!document.querySelector('[data-testid="doc-scroll"] p'));
await settle(s.page, { extraMs: 700 });
await s.page.evaluate(() => {
  window.__pollDiffConfig = { intervalleMs: 100, timeoutMs: 100000 };
  window.__readDelayMs = 300;
  window.__readConc = 0;
  window.__readConcMax = 0;
});
await commenter(2, "chevauchement");
await envoyer("vera"); // contenu inchange -> le poll tourne (lectures lentes) sans trouver de diff
await s.page.waitForTimeout(1000); // ~10 intervalles pendant des lectures de 300 ms
const concMax = await s.page.evaluate(() => window.__readConcMax);
check(concMax === 1, `pas de chevauchement de ticks : concurrence de lecture max = ${concMax} (drapeau enLecture)`);

// FALSIF regle 9 : sous saboterChevauchement, le garde saute -> les lectures se chevauchent.
await gotoWithRetry(s.page, `${srv.baseUrl}/?case=md`, () => !!document.querySelector('[data-testid="doc-scroll"] p'));
await settle(s.page, { extraMs: 700 });
await s.page.evaluate(() => {
  window.__pollDiffConfig = { intervalleMs: 100, timeoutMs: 100000, saboterChevauchement: true };
  window.__readDelayMs = 300;
  window.__readConc = 0;
  window.__readConcMax = 0;
});
await commenter(2, "chevauchement sabote");
await envoyer("vera");
await s.page.waitForTimeout(1000);
const concMaxSab = await s.page.evaluate(() => window.__readConcMax);
check(concMaxSab > 1, `FALSIF regle 9 : sous saboterChevauchement, chevauchement observe (concMax=${concMaxSab}) -> le garde enLecture mord`);

check(s.consoleErrors.length === 0, "0 erreur console (phases A-G)" + (s.consoleErrors.length ? " :: " + s.consoleErrors.join(" | ").slice(0, 300) : ""));

// ---- PHASE F : FALSIFICATION regle 9 (saboterArret) ----
// On desarme l'arret du poller. Le diff est trouve mais le poll NE s'arrete PAS :
// les lectures doivent CONTINUER apres le diff. Si elles continuent, c'est que la
// borne mord reellement quand elle n'est pas sabotee (le check "aucune requete apres
// arret" de la phase B rougirait dans ce monde-la). Sabotage par LEVIER explicite.
await gotoWithRetry(s.page, `${srv.baseUrl}/?case=md`, () => !!document.querySelector('[data-testid="doc-scroll"] p'));
await settle(s.page, { extraMs: 700 });
await s.page.evaluate(() => { window.__pollDiffConfig = { intervalleMs: 120, timeoutMs: 100000, saboterArret: true }; });
await commenter(2, "sabotage");
await envoyer("vera");
const MDs = await s.page.evaluate(() => window.__docContent);
await s.page.evaluate((c) => { window.__docContent = c; }, MDs.replace("Fin du document.", "Fin du document, sabotage."));
await s.page.waitForSelector('[data-testid="vue-diff"]', { timeout: 4000 });
const readsSabDiff = await reads();
await s.page.waitForTimeout(700); // ~5 ticks
const readsSabApres = await reads();
check(
  readsSabApres > readsSabDiff,
  `FALSIF regle 9 : sous saboterArret le poll NE s'arrete PAS (reads ${readsSabDiff}->${readsSabApres}) -> le check d'arret de la phase B est discriminant`,
);

await s.close();
srv.stop();
done();
