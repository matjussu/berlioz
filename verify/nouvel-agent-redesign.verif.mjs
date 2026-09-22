// VECTEUR REDESIGN NOUVEL AGENT (paquet 3, 22/09). Monte la VRAIE AgentSetup dans
// le harness de rendu (verify/doc-render, meme React + meme CSS que l'app), avec
// agentHost STUBBE : AUCUN moteur, AUCUN port 8790, zero quota. Il juge le
// PARCOURS bout-en-bout et le RENDU de la refonte :
//   A. Decrire : selecteur segmente Creer/Importer, Nom + Role sur une ligne,
//      puce slug derivee, pieces jointes demotees dans "Contexte facultatif".
//   B. Rediger -> l'ecran passe en generation (agent.brouiller appele) ; on
//      injecte le brouillon transient (window.__emitBrouillon) -> Epreuve en DEUX
//      colonnes (manuscrit a gauche = heros, rail reglages/reco/conseils a
//      droite). Cases decochees par defaut ; en cocher une la branche. Valider ->
//      agent.create recoit le CLAUDE.md RELU + le seul outil coche ; onDone.
//   C. Import : meme langage, inventaire (ce qui sera repris / ce qui ne le sera PAS).
// Les captures partent a l'oracle vision. 0 erreur console partout.
//
// Le bout-en-bout de l'import contre le VRAI moteur est deja couvert par
// import-copie-ui.verif.mjs (ecriture disque) ; ici on juge le RENDU nettoye.
//
// Usage : node verify/nouvel-agent-redesign.verif.mjs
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

const CLAUDE_MD = `## Rôle

Tu es Nora, assistante d'ingénierie. Tu aides à la conception,
au prototypage et à la revue technique, en gardant la trace des décisions.

## Ce que tu fais
- Lire un cahier des charges, en tirer les questions ouvertes
- Proposer 2-3 pistes, dire laquelle tu recommandes et pourquoi
- Rédiger des notes courtes, citer la mesure qui porte une décision

## Ton
Sobre, direct, en français. Pas de flatterie, pas de remplissage.`;

const RECOS = [
  { type: "connecteur", id: "context7", nom: "context7", pourquoi: "Docs de libs à jour, utile pour du code." },
  { type: "categorie", id: "verify-web", nom: "verify-web", pourquoi: "Vérif de livrable web avant de conclure." },
  { type: "connecteur", id: "google-drive", nom: "Google Drive", pourquoi: "Suggestion, décochée par défaut." },
];
const CONSEILS = [{ type: "vigilance", texte: "Cadre les tâches irréversibles : demande avant d'agir." }];

// ===== A. DECRIRE : segmente, 2 colonnes nom/role, puce slug, contexte facultatif =====
{
  const s = await launchPage({ device: "desktop" });
  await s.page.setViewportSize({ width: 1200, height: 940 });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=agent-decrire`, () => !!document.querySelector('[data-surface="creation-agent"]'));
  await settle(s.page, { extraMs: 300 });

  const surf = s.page.locator('[data-surface="creation-agent"]');
  check((await surf.count()) === 1, "A: la surface creation-agent est montee");

  // Selecteur segmente Creer/Importer, Creer actif.
  const segs = surf.locator('[role="radiogroup"] [role="radio"]');
  check((await segs.count()) === 2, "A: selecteur segmente a deux modes");
  check((await segs.nth(0).getAttribute("aria-checked")) === "true", "A: 'Creer' est le mode actif");

  // Nom + Role sur une ligne (meme hauteur = meme rangee).
  const nom = surf.locator("input").nth(0);
  const role = surf.locator("input").nth(1);
  await nom.fill("Nora");
  await role.fill("Assistante d'ingénierie");
  await settle(s.page, { extraMs: 150 });
  const bNom = await nom.boundingBox();
  const bRole = await role.boundingBox();
  check(Math.abs(bNom.y - bRole.y) < 2, `A: Nom et Role sur la meme ligne (dy=${Math.round(Math.abs(bNom.y - bRole.y))})`);

  // Puce slug derivee, citee sous les champs.
  check((await surf.locator('.rk-puce:has-text("agents/nora")').count()) >= 1, "A: la puce slug 'agents/nora' est citee");

  // Contexte facultatif : bloc demote avec lien (url) + choisir une image.
  const txt = (await surf.innerText()).toLowerCase();
  check(txt.includes("contexte facultatif"), "A: bloc 'Contexte facultatif' present");
  check((await surf.locator('input[type="url"]').count()) === 1, "A: champ lien (url) present dans le contexte");
  check(txt.includes("choisir une image"), "A: choix d'image present dans le contexte");

  await settle(s.page, { extraMs: 200 });
  await s.page.screenshot({ path: path.join(OUT, "nouvel-agent-decrire.png") });
  check(s.consoleErrors.length === 0, "A: 0 erreur console" + (s.consoleErrors.length ? " :: " + s.consoleErrors.join(" | ").slice(0, 200) : ""));
  await s.close();
}

// ===== B. REDIGER -> EPREUVE 2 colonnes -> VALIDER =====
{
  const s = await launchPage({ device: "desktop" });
  await s.page.setViewportSize({ width: 1280, height: 1000 });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=agent-decrire`, () => !!document.querySelector('[data-surface="creation-agent"]'));
  await settle(s.page, { extraMs: 200 });

  await s.page.locator('[data-surface="creation-agent"] input').nth(0).fill("Nora");
  await s.page.locator('[data-surface="creation-agent"] input').nth(1).fill("Assistante d'ingénierie");
  await s.page.locator('[data-surface="creation-agent"] button:has-text("Rédiger avec")').click();
  // Phase generation : le pave d'attente apparait -> l'ecouteur d'event est arme.
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("se documente"), { timeout: 5000 });
  check(true, "B: 'Rédiger' bascule en generation (l'intendant travaille)");

  // Injecter le brouillon transient -> bascule en relecture (aucun moteur).
  await s.page.evaluate(
    ({ md, recos, conseils }) =>
      window.__emitBrouillon({ operation: "creer", slug: "nora", nom: "Nora", role: "Assistante d'ingénierie", claude_md: md, recommandations: recos, conseils }),
    { md: CLAUDE_MD, recos: RECOS, conseils: CONSEILS },
  );
  await s.page.waitForFunction(() => !!document.querySelector('[data-surface="creation-agent-relecture"]'), { timeout: 5000 });
  await settle(s.page, { extraMs: 400 });

  const rel = s.page.locator('[data-surface="creation-agent-relecture"]');
  const editeur = rel.locator("textarea").first();
  check((await editeur.inputValue()).includes("Tu es Nora"), "B: le manuscrit de l'intendant est charge dans l'editeur");

  // Deux colonnes : le rail (1er select) est a DROITE de l'editeur, editeur plus large.
  const bEd = await editeur.boundingBox();
  const bSel = await rel.locator("select").first().boundingBox();
  check(bSel.x > bEd.x + bEd.width - 5, `B: le rail est a DROITE du manuscrit (edX2=${Math.round(bEd.x + bEd.width)} railX=${Math.round(bSel.x)})`);
  check(bEd.width > bSel.width, `B: le manuscrit (heros) est plus large que le rail (ed=${Math.round(bEd.width)} rail~${Math.round(bSel.width)})`);
  check((await rel.locator("select").count()) === 2, "B: le rail porte Modele + Effort");

  // Recommandations : 3, decochees par defaut ; en cocher une la branche.
  const cases = rel.locator('input[type="checkbox"]');
  check((await cases.count()) === 3, "B: 3 recommandations d'outils");
  check((await cases.nth(0).isChecked()) === false, "B: cases decochees par defaut (rien branche sans geste)");
  await cases.nth(0).check();
  check((await cases.nth(0).isChecked()) === true, "B: cocher une recommandation la selectionne");

  const txtRel = (await rel.innerText()).toLowerCase();
  check(txtRel.includes("conseils de l'intendant"), "B: bloc Conseils present dans le rail");
  check(txtRel.includes("cadre les tâches irréversibles"), "B: le conseil de vigilance est affiche");

  await s.page.screenshot({ path: path.join(OUT, "nouvel-agent-epreuve.png") });

  // Valider -> agent.create recoit le CLAUDE.md RELU + le SEUL outil coche ; onDone.
  await rel.locator('button:has-text("Valider et créer")').click();
  await s.page.waitForFunction(() => !!window.__created, { timeout: 5000 });
  const cree = await s.page.evaluate(() => window.__created);
  check(String(cree.claude_md).includes("Tu es Nora"), "B: agent.create recoit le CLAUDE.md RELU (G2)");
  check(
    Array.isArray(cree.outils_a_brancher) && cree.outils_a_brancher.length === 1 && cree.outils_a_brancher[0].id === "context7",
    `B: seul l'outil coche est branche a la creation (G3) (recu ${JSON.stringify(cree.outils_a_brancher)})`,
  );
  check((await s.page.evaluate(() => window.__done)) === "nora", "B: onDone(slug) declenche apres creation");
  check(s.consoleErrors.length === 0, "B: 0 erreur console" + (s.consoleErrors.length ? " :: " + s.consoleErrors.join(" | ").slice(0, 200) : ""));
  await s.close();
}

// ===== C. IMPORT : rendu nettoye + inventaire deux listes =====
{
  const s = await launchPage({ device: "desktop" });
  await s.page.setViewportSize({ width: 1200, height: 940 });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=agent-import`, () => !!document.querySelector('[data-surface="import"]'));
  await settle(s.page, { extraMs: 250 });

  const imp = s.page.locator('[data-surface="import"]');
  check((await imp.innerText()).toLowerCase().includes("importer un dossier d'agent existant"), "C: titre d'import present");
  await imp.locator("input[placeholder='/home/vous/mon-agent']").fill("/home/vous/mon-agent");
  await imp.locator('button:has-text("Analyser")').click();
  await s.page.waitForFunction(() => document.body.innerText.toLowerCase().includes("ce qui sera repris"), { timeout: 5000 });
  const txtImp = (await imp.innerText()).toLowerCase();
  check(txtImp.includes("ce qui sera repris"), "C: l'inventaire liste ce qui sera repris");
  check(txtImp.includes("ce qui ne sera pas repris"), "C: l'inventaire liste ce qui ne sera PAS repris");

  await settle(s.page, { extraMs: 200 });
  await s.page.screenshot({ path: path.join(OUT, "nouvel-agent-import.png") });
  check(s.consoleErrors.length === 0, "C: 0 erreur console" + (s.consoleErrors.length ? " :: " + s.consoleErrors.join(" | ").slice(0, 200) : ""));
  await s.close();
}

srv.stop();
done();
