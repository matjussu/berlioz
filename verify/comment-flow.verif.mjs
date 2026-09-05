// VERIFY lot 1b : flux commentaires + file, sur la VRAIE vue Document (?case=md ->
// DocumentView -> CommentedMarkdown). Harness isole, aucun moteur/8790. Les checks
// doublent comme FALSIFICATIONS (regle 9) : commenter ne mute PAS editor.children ;
// double-clic = mot entier ; supprimer retire la decoration ; fermeture file non vide
// -> confirmation ; fermeture file vide -> aucune confirmation.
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
await gotoWithRetry(s.page, `${srv.baseUrl}/?case=md`, () => !!document.querySelector('[data-testid="doc-scroll"] p'));
await settle(s.page, { extraMs: 700 });

const childrenAvant = await s.page.evaluate(() => JSON.stringify(window.__docEditor.children));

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
  await settle(s.page, { extraMs: 250 });
}

// --- 1er commentaire par double-clic ---
await commenter(0, "il faut clarifier ce point");
const n1 = await s.page.locator('[data-testid="remarque"]').count();
check(n1 === 1, `1 remarque dans la file (n=${n1})`);
check((await s.page.locator("[data-comment]").count()) >= 1, "le passage est surligne (decoration)");
check((await s.page.locator('[data-testid="compteur"]').textContent())?.trim() === "1", "compteur = 1");
const passage1 = ((await s.page.locator('[data-testid="remarque"] blockquote').first().textContent()) || "").trim();
check(/^\S+$/.test(passage1), `double-clic = MOT entier, sans espace (passage="${passage1}")`);

// --- 2 commentaires de plus (mots differents de la meme phrase) ---
await commenter(2, "reformuler");
await commenter(4, "verifier la source");
const n3 = await s.page.locator('[data-testid="remarque"]').count();
check(n3 === 3, `3 remarques dans la file (n=${n3})`);
const decosDistinctes = await s.page.evaluate(() => new Set([...document.querySelectorAll("[data-comment]")].map((e) => e.getAttribute("data-comment"))).size);
check(decosDistinctes === 3, `3 decorations DISTINCTES coexistent (distinct=${decosDistinctes})`);

// --- FALSIF non-mutation : editor.children inchange + sans prop comment ---
const childrenApres = await s.page.evaluate(() => JSON.stringify(window.__docEditor.children));
check(childrenApres === childrenAvant, "commenter NE mute PAS editor.children (identique avant/apres 3 commentaires)");
check(!childrenApres.includes('"comment"'), "editor.children ne porte AUCUNE prop comment (decoration, pas marque)");

// --- suppression : la decoration part avec la remarque ---
await s.page.locator('[data-testid="supprimer"]').first().click();
await settle(s.page, { extraMs: 200 });
const n2 = await s.page.locator('[data-testid="remarque"]').count();
check(n2 === 2, `apres suppression : 2 remarques (n=${n2})`);
const decosApresSuppr = await s.page.evaluate(() => new Set([...document.querySelectorAll("[data-comment]")].map((e) => e.getAttribute("data-comment"))).size);
check(decosApresSuppr === 2, `apres suppression : 2 decorations (la supprimee est retiree, distinct=${decosApresSuppr})`);

// --- fermeture file NON VIDE -> confirmation ---
await s.page.click('[data-testid="retour"]');
await settle(s.page, { extraMs: 150 });
check((await s.page.locator('[data-testid="confirm-fermeture"]').count()) === 1, "fermeture file non vide -> confirmation affichee");
await s.page.screenshot({ path: path.join(OUT, "comment-flow.png") });
await s.page.locator('[data-testid="confirm-fermeture"] button', { hasText: "Annuler" }).click().catch(() => {});
await s.page.getByRole("button", { name: "Annuler" }).click().catch(() => {});
await settle(s.page, { extraMs: 150 });

// --- vider la file puis fermeture -> AUCUNE confirmation ---
await s.page.locator('[data-testid="supprimer"]').first().click();
await settle(s.page, { extraMs: 120 });
await s.page.locator('[data-testid="supprimer"]').first().click();
await settle(s.page, { extraMs: 150 });
check((await s.page.locator('[data-testid="remarque"]').count()) === 0, "file videe (0 remarque)");
await s.page.click('[data-testid="retour"]');
await settle(s.page, { extraMs: 150 });
check((await s.page.locator('[data-testid="confirm-fermeture"]').count()) === 0, "fermeture file VIDE -> AUCUNE confirmation (parasite = rouge)");

check(s.consoleErrors.length === 0, "0 erreur console" + (s.consoleErrors.length ? " :: " + s.consoleErrors.join(" | ").slice(0, 300) : ""));

await s.close();
srv.stop();
done();
