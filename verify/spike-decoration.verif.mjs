// SPIKE lot 1b : une decoration Slate tient-elle sur l'editeur Plate readOnly SANS
// muter le document ? Harness isole (vrai editeur, aucun moteur ni 8790). Prouve :
// (a) affichage + coexistence ; (b) NON-MUTATION de editor.children ; (c) survie au
// re-render ; (d) survie au scroll. Verdict en tete de l'order-done.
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
await gotoWithRetry(s.page, `${srv.baseUrl}/?case=spike`, () => !!document.querySelector("[data-comment]"));
await settle(s.page, { extraMs: 500 });
await s.page.screenshot({ path: path.join(OUT, "spike-decoration.png") });

// (a) affichage + coexistence : 2 decorations distinctes rendues
const aff = await s.page.evaluate(() => {
  const els = [...document.querySelectorAll("[data-comment]")];
  return { count: els.length, distinct: new Set(els.map((e) => e.getAttribute("data-comment"))).size };
});
check(aff.count >= 2 && aff.distinct >= 2, `spike (a): 2 decorations DISTINCTES affichees (count=${aff.count}, distinct=${aff.distinct})`);

// (b) NON-MUTATION : editor.children ne porte PAS la prop comment, et est identique avant/apres re-render
const before = await s.page.evaluate(() => JSON.stringify(window.__spikeEditor.children));
check(!before.includes('"comment"'), "spike (b): editor.children NE porte PAS la prop comment (decoration != marque, document intact)");
await s.page.click('[data-testid="rerender"]');
await settle(s.page, { extraMs: 250 });
const after = await s.page.evaluate(() => JSON.stringify(window.__spikeEditor.children));
check(before === after, "spike (b): editor.children STRICTEMENT identique avant/apres re-render (non-mutation)");

// (c) survie au re-render
const apresRerender = await s.page.evaluate(() => document.querySelectorAll("[data-comment]").length);
check(apresRerender >= 2, "spike (c): les decorations survivent au re-render");

// (d) survie au scroll (aller-retour)
await s.page.evaluate(() => { const el = document.querySelector(".overflow-y-auto"); if (el) el.scrollTop = el.scrollHeight; });
await settle(s.page, { extraMs: 200 });
await s.page.evaluate(() => { const el = document.querySelector(".overflow-y-auto"); if (el) el.scrollTop = 0; });
await settle(s.page, { extraMs: 200 });
const apresScroll = await s.page.evaluate(() => document.querySelectorAll("[data-comment]").length);
check(apresScroll >= 2, "spike (d): les decorations survivent au scroll (aller-retour)");

check(s.consoleErrors.length === 0, "spike: 0 erreur console" + (s.consoleErrors.length ? " :: " + s.consoleErrors.join(" | ").slice(0, 300) : ""));

await s.close();
srv.stop();
done();
