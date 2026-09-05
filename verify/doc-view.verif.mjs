// VERIFY-KIT vue Document (lot 1a). Rendu isole (harness verify/doc-render), moteur
// stubbe : AUCUN port 8790, verify-kit choisit un port libre (>=4321) et tue par port.
// Les checks doublent comme FALSIFICATIONS (regle 9) : .txt sans h1 prouve l'absence
// d'interpretation Markdown ; le YAML du frontmatter absent prouve qu'il est cache.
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

// ---- .md riche : titres, tableau, code, lien rendus ; frontmatter CACHE ----
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=md`, () => !!document.querySelector("button"));
  await s.page.waitForFunction(() => !!document.querySelector("h1"), { timeout: 8000 }).catch(() => {});
  await settle(s.page, { extraMs: 500 });
  await s.page.screenshot({ path: path.join(OUT, "doc-md.png") });
  const r = await s.page.evaluate(() => ({
    h1: !!document.querySelector("h1"),
    table: !!document.querySelector("table") && document.querySelectorAll("td").length >= 4,
    code: !!document.querySelector("pre"),
    link: !!document.querySelector('a[href="https://example.com"]'),
    strong: !!document.querySelector("strong"),
    fmHidden: !/Fixture riche/.test(document.body.textContent || "") && !/tags:/.test(document.body.textContent || ""),
  }));
  check(r.h1, "md: titres rendus (h1)");
  check(r.table, "md: tableau rendu (table + cellules)");
  check(r.code, "md: bloc de code rendu (pre)");
  check(r.link, "md: lien rendu avec href correct");
  check(r.strong, "md: gras rendu");
  check(r.fmHidden, "md: frontmatter CACHE - le YAML n'apparait pas (rougit si non detache)");
  check(s.consoleErrors.length === 0, "md: 0 erreur console" + (s.consoleErrors.length ? " :: " + s.consoleErrors.join(" | ").slice(0, 300) : ""));
  await s.close();
}

// ---- .txt : rendu BRUT, aucune interpretation Markdown ----
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=txt`, () => !!document.querySelector("button"));
  await settle(s.page, { extraMs: 400 });
  await s.page.screenshot({ path: path.join(OUT, "doc-txt.png") });
  const r = await s.page.evaluate(() => ({
    pre: !!document.querySelector("pre"),
    noMarkdown: !document.querySelector("h1") && !document.querySelector("table"),
    brut: /Ceci n'est pas un titre/.test(document.body.textContent || ""),
  }));
  check(r.pre, "txt: rendu en monospace (pre)");
  check(r.noMarkdown, "txt: AUCUNE interpretation Markdown (ni h1 ni table) - rougit si le .txt etait interprete");
  check(r.brut, "txt: le texte brut est present tel quel");
  check(s.consoleErrors.length === 0, "txt: 0 erreur console" + (s.consoleErrors.length ? " :: " + s.consoleErrors.join(" | ").slice(0, 300) : ""));
  await s.close();
}

// ---- fichier introuvable : etat dit, pas d'ecran vide ni crash ----
{
  const s = await launchPage({ device: "desktop" });
  await gotoWithRetry(s.page, `${srv.baseUrl}/?case=missing`, () => !!document.querySelector("button"));
  await settle(s.page, { extraMs: 300 });
  await s.page.screenshot({ path: path.join(OUT, "doc-missing.png") });
  const r = await s.page.evaluate(() => /introuvable/i.test(document.body.textContent || ""));
  check(r, "missing: etat 'fichier introuvable' affiche (pas d'ecran vide ni crash)");
  check(s.consoleErrors.length === 0, "missing: 0 erreur console" + (s.consoleErrors.length ? " :: " + s.consoleErrors.join(" | ").slice(0, 300) : ""));
  await s.close();
}

srv.stop();
done();
